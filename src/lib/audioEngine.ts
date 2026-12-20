import type { UnifiedTrack } from '../types/music';

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const EQ_PRESETS: Record<string, [number, number, number, number, number]> = {
  Flat: [0, 0, 0, 0, 0],
  Warm: [3, 2, 0, -1, -2],
  Vocal: [-2, 0, 4, 3, 1],
  Bass: [6, 4, 0, -1, 0],
  Studio: [2, 1, -1, 2, 3],
};

interface AudioEngineCallbacks {
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onBufferingChange?: (isBuffering: boolean) => void;
  onTrackEnded: () => void;
  onError: (message: string) => void;
  onNext?: () => void;
  onPrev?: () => void;
  onPlayCommand?: () => void;
  onPauseCommand?: () => void;
  onSeekCommand?: (seconds: number) => void;
}

declare global {
  interface Window {
    MusicKit?: {
      getInstance: () => {
        isAuthorized: boolean;
        setQueue: (opts: { song: string }) => Promise<void>;
        play: () => Promise<void>;
        pause: () => void;
      };
    };
  }
}

class AuraAudioEngine {
  private eqAudio: HTMLAudioElement;
  private directAudio: HTMLAudioElement;
  private activeElement: HTMLAudioElement;
  private activeMode: 'eq' | 'direct' | 'musickit' = 'direct';
  private audioCtx: AudioContext | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private eqSourceConnected = false;
  private eqEnabled = false;
  private eqBands: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  private volume = 0.85;
  private muted = false;
  private normalize = false;
  private callbacks: AudioEngineCallbacks | null = null;
  private currentTrack: UnifiedTrack | null = null;

  constructor() {
    this.eqAudio = new Audio();
    this.eqAudio.preload = 'metadata';
    this.eqAudio.crossOrigin = 'anonymous';

    this.directAudio = new Audio();
    this.directAudio.preload = 'metadata';

    this.activeElement = this.directAudio;
    this.bindEvents(this.eqAudio, 'eq');
    this.bindEvents(this.directAudio, 'direct');
  }

  private bindEvents(el: HTMLAudioElement, mode: 'eq' | 'direct') {
    el.addEventListener('timeupdate', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onTimeUpdate(el.currentTime || 0, el.duration || this.currentTrack?.durationSeconds || 0);
    });
    el.addEventListener('loadedmetadata', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onTimeUpdate(el.currentTime || 0, el.duration || this.currentTrack?.durationSeconds || 0);
    });
    el.addEventListener('waiting', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onBufferingChange?.(true);
    });
    el.addEventListener('canplay', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onBufferingChange?.(false);
    });
    el.addEventListener('playing', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onBufferingChange?.(false);
      this.callbacks?.onPlayStateChange(true);
      this.syncMediaSessionPlaybackState('playing');
    });
    el.addEventListener('pause', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onBufferingChange?.(false);
      this.callbacks?.onPlayStateChange(false);
      this.syncMediaSessionPlaybackState('paused');
    });
    el.addEventListener('ended', () => {
      if (this.activeElement !== el) return;
      this.callbacks?.onBufferingChange?.(false);
      this.callbacks?.onTrackEnded();
    });
    el.addEventListener('error', () => {
      if (this.activeElement !== el) return;
      if (mode === 'eq' && this.currentTrack?.streamUrl && !this.currentTrack.streamUrl.startsWith('blob:')) {
        this.fallbackToDirectAudio(this.currentTrack.streamUrl);
        return;
      }
      this.callbacks?.onBufferingChange?.(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError('Unable to play this audio source. The stream may be unavailable.');
    });
  }

  private ensureWebAudioGraph() {
    if (this.eqSourceConnected) return;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    this.audioCtx = new AudioContextCtor();
    const source = this.audioCtx.createMediaElementSource(this.eqAudio);

    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = this.audioCtx!.createBiquadFilter();
      filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.1;
      filter.gain.value = this.eqEnabled ? this.eqBands[idx] : 0;
      return filter;
    });

    this.gainNode = this.audioCtx.createGain();
    this.applyGain();

    let node: AudioNode = source;
    for (const filter of this.eqFilters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(this.gainNode);
    this.gainNode.connect(this.audioCtx.destination);
    this.eqSourceConnected = true;
  }

  private applyGain() {
    const effective = this.muted ? 0 : this.normalize ? Math.min(1, this.volume * 0.92) : this.volume;
    this.directAudio.volume = effective;
    this.eqAudio.volume = 1;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(effective, this.audioCtx.currentTime, 0.02);
    }
  }

  private async fallbackToDirectAudio(url: string) {
    this.eqAudio.pause();
    this.eqAudio.removeAttribute('src');
    this.activeMode = 'direct';
    this.activeElement = this.directAudio;
    this.directAudio.src = url;
    this.applyGain();
    try {
      await this.directAudio.play();
    } catch {
      this.callbacks?.onBufferingChange?.(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError('Playback blocked by browser or stream host.');
    }
  }

  public setCallbacks(callbacks: AudioEngineCallbacks) {
    this.callbacks = callbacks;
    this.registerMediaSessionHandlers();
  }

  public syncExternalPlayback(track: UnifiedTrack, playing: boolean) {
    this.updateMediaSessionMetadata(track);
    this.syncMediaSessionPlaybackState(playing ? 'playing' : 'paused');
  }

  public async playTrack(track: UnifiedTrack, resolvedUrl: string) {
    this.stopAllEngines();
    this.currentTrack = track;
    this.updateMediaSessionMetadata(track);
    this.callbacks?.onPlayStateChange(false);
    this.callbacks?.onBufferingChange?.(true);

    if (track.provider === 'apple_music' && track.playabilityStatus === 'playable' && window.MusicKit) {
      try {
        const mk = window.MusicKit.getInstance();
        if (mk.isAuthorized) {
          this.activeMode = 'musickit';
          await mk.setQueue({ song: track.providerTrackId });
          await mk.play();
          this.callbacks?.onBufferingChange?.(false);
          this.callbacks?.onPlayStateChange(true);
          return;
        }
      } catch {
        // Fall through to preview URL if present
      }
    }

    const eqSupportedProvider =
      resolvedUrl.startsWith('blob:') ||
      (this.eqEnabled &&
        (track.provider === 'audius' ||
          track.provider === 'internet_archive' ||
          track.provider === 'jamendo'));

    if (eqSupportedProvider) {
      this.ensureWebAudioGraph();
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      this.activeMode = 'eq';
      this.activeElement = this.eqAudio;
      this.eqAudio.src = resolvedUrl;
      this.applyGain();
      await this.eqAudio.play();
    } else {
      this.activeMode = 'direct';
      this.activeElement = this.directAudio;
      this.directAudio.src = resolvedUrl;
      this.applyGain();
      await this.directAudio.play();
    }
  }

  public stopAllEngines() {
    this.eqAudio.pause();
    this.directAudio.pause();
    this.callbacks?.onBufferingChange?.(false);
    try {
      if (window.MusicKit) {
        const mk = window.MusicKit.getInstance();
        if (mk.isAuthorized) mk.pause();
      }
    } catch {
      // Ignore when MusicKit not configured
    }
  }

  public async resume() {
    if (this.activeMode === 'musickit' && window.MusicKit) {
      await window.MusicKit.getInstance().play();
      this.callbacks?.onPlayStateChange(true);
      return;
    }
    if (this.activeMode === 'eq' && this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
    this.callbacks?.onBufferingChange?.(true);
    await this.activeElement.play();
  }

  public pause() {
    if (this.activeMode === 'musickit' && window.MusicKit) {
      window.MusicKit.getInstance().pause();
      this.callbacks?.onPlayStateChange(false);
      return;
    }
    this.activeElement.pause();
  }

  public seekTo(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    if (this.activeMode === 'musickit') return;
    const clamped = Math.max(0, Math.min(seconds, this.activeElement.duration || seconds));
    this.activeElement.currentTime = clamped;
    this.callbacks?.onTimeUpdate(clamped, this.activeElement.duration || this.currentTrack?.durationSeconds || 0);
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyGain();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    this.applyGain();
  }

  public setNormalizeVolume(enabled: boolean) {
    this.normalize = enabled;
    this.applyGain();
  }

  public setEqualizer(enabled: boolean, bands: [number, number, number, number, number]) {
    this.eqEnabled = enabled;
    this.eqBands = bands;
    if (this.audioCtx && this.eqFilters.length === 5) {
      this.eqFilters.forEach((filter, idx) => {
        filter.gain.setTargetAtTime(enabled ? bands[idx] : 0, this.audioCtx!.currentTime, 0.02);
      });
    }
  }

  private updateMediaSessionMetadata(track: UnifiedTrack) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'AURA',
        artwork: track.artworkUrl
          ? [{ src: track.artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    } catch {
      // Ignore unsupported media session environments
    }
  }

  private syncMediaSessionPlaybackState(state: 'playing' | 'paused') {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore
    }
  }

  private registerMediaSessionHandlers() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (this.callbacks?.onPlayCommand) this.callbacks.onPlayCommand();
        else this.resume().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (this.callbacks?.onPauseCommand) this.callbacks.onPauseCommand();
        else this.pause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        this.callbacks?.onPrev?.();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        this.callbacks?.onNext?.();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          if (this.callbacks?.onSeekCommand) this.callbacks.onSeekCommand(details.seekTime);
          else this.seekTo(details.seekTime);
        }
      });
    } catch {
      // Ignore unsupported actions
    }
  }
}

export const audioEngine = new AuraAudioEngine();
