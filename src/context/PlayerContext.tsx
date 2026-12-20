import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { audioEngine } from '../lib/audioEngine';
import { resolveLocalTrackStreamUrl } from '../lib/localDb';
import type { RepeatMode, UnifiedTrack } from '../types/music';
import { useAura } from './AuraContext';
import { YouTubePlayer, type YouTubeController } from '../components/YouTubePlayer';

const PLAYER_STORAGE_KEY = 'aura_player_queue_v1';

interface PersistedPlayerState {
  queue: UnifiedTrack[];
  currentIndex: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

function sanitizeTrackForStorage(track: UnifiedTrack): UnifiedTrack {
  if (track.streamUrl?.startsWith('blob:')) {
    const { streamUrl: _drop, ...rest } = track;
    return rest;
  }
  return track;
}

function loadPersistedPlayerState(defaultShuffle: boolean, defaultRepeat: RepeatMode): PersistedPlayerState {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) {
      return { queue: [], currentIndex: -1, volume: 0.85, shuffle: defaultShuffle, repeat: defaultRepeat };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedPlayerState>;
    const queue = Array.isArray(parsed.queue) ? parsed.queue.slice(0, 150) : [];
    const idx =
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0 && parsed.currentIndex < queue.length
        ? parsed.currentIndex
        : queue.length > 0
          ? 0
          : -1;
    return {
      queue,
      currentIndex: idx,
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.85,
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : defaultShuffle,
      repeat: parsed.repeat === 'all' || parsed.repeat === 'one' || parsed.repeat === 'off' ? parsed.repeat : defaultRepeat,
    };
  } catch {
    return { queue: [], currentIndex: -1, volume: 0.85, shuffle: defaultShuffle, repeat: defaultRepeat };
  }
}

interface PlayerContextValue {
  currentTrack: UnifiedTrack | null;
  queue: UnifiedTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isNowPlayingOpen: boolean;
  setIsNowPlayingOpen: (open: boolean) => void;
  isQueueOpen: boolean;
  setIsQueueOpen: (open: boolean) => void;
  playbackError: string | null;
  isYouTubePlayerOpen: boolean;
  openYouTubePlayer: () => void;
  playTrack: (track: UnifiedTrack, newQueue?: UnifiedTrack[]) => Promise<void>;
  togglePlay: () => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: UnifiedTrack) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { preferences, recordPlay, showToast } = useAura();

  const initialPersisted = useMemo(
    () => loadPersistedPlayerState(preferences.defaultShuffle, preferences.defaultRepeat),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [queue, setQueue] = useState<UnifiedTrack[]>(initialPersisted.queue);
  const [currentIndex, setCurrentIndex] = useState<number>(initialPersisted.currentIndex);
  const [currentTrack, setCurrentTrack] = useState<UnifiedTrack | null>(
    initialPersisted.currentIndex >= 0 ? initialPersisted.queue[initialPersisted.currentIndex] ?? null : null,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    initialPersisted.currentIndex >= 0
      ? initialPersisted.queue[initialPersisted.currentIndex]?.durationSeconds ?? 0
      : 0,
  );
  const [volume, setVolumeState] = useState(initialPersisted.volume);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(initialPersisted.shuffle);
  const [repeat, setRepeat] = useState<RepeatMode>(initialPersisted.repeat);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const queueRef = useRef(queue);
  const indexRef = useRef(currentIndex);
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  const autoplayRef = useRef(preferences.autoplay);
  const consecutiveFailuresRef = useRef(0);
  const activeTrackRef = useRef<UnifiedTrack | null>(null);
  const startedTrackRef = useRef<UnifiedTrack | null>(null);
  const embeddedRef = useRef(false);
  const embeddedRecordedRef = useRef(false);
  const youtubeRetryAfterRef = useRef(new Map<string, number>());
  const youtubeController = useRef<YouTubeController | null>(null);
  const mediaCommandsRef = useRef<{ play: () => void; pause: () => void; seek: (seconds: number) => void } | null>(null);
  const [embeddedTrack, setEmbeddedTrack] = useState<UnifiedTrack | null>(null);

  const useYouTubeFallback = useCallback(() => {
    const track = activeTrackRef.current;
    if (track?.provider !== 'youtube_music' || !/^[A-Za-z0-9_-]{11}$/.test(track.providerTrackId)) return false;
    if (!embeddedRef.current) {
      embeddedRef.current = true;
      const retries = youtubeRetryAfterRef.current;
      if (retries.size >= 100 && !retries.has(track.providerTrackId)) {
        retries.delete(retries.keys().next().value!);
      }
      retries.set(track.providerTrackId, Date.now() + 30_000);
      audioEngine.stopAllEngines();
      audioEngine.syncExternalPlayback(track, false);
      setPlaybackError(null);
      setIsBuffering(true);
      setEmbeddedTrack(track);
    }
    return true;
  }, []);

  useEffect(() => {
    const player = youtubeController.current;
    if (!player) return;
    player.setVolume(Math.round(volume * 100));
    if (isMuted) player.mute();
    else player.unMute();
  }, [volume, isMuted, embeddedTrack]);

  queueRef.current = queue;
  indexRef.current = currentIndex;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  autoplayRef.current = preferences.autoplay;

  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    audioEngine.setEqualizer(preferences.eqEnabled, preferences.eqBands);
    audioEngine.setNormalizeVolume(preferences.normalizeVolume);
  }, [preferences.eqEnabled, preferences.eqBands, preferences.normalizeVolume]);

  useEffect(() => {
    try {
      const payload: PersistedPlayerState = {
        queue: queue.slice(0, 150).map(sanitizeTrackForStorage),
        currentIndex,
        volume,
        shuffle,
        repeat,
      };
      localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [queue, currentIndex, volume, shuffle, repeat]);

  const startPlaybackForTrack = useCallback(
    async (track: UnifiedTrack) => {
      activeTrackRef.current = track;
      startedTrackRef.current = null;
      embeddedRef.current = false;
      embeddedRecordedRef.current = false;
      setEmbeddedTrack(null);
      audioEngine.stopAllEngines();
      setPlaybackError(null);
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setIsPlaying(false);

      if (
        track.playabilityStatus === 'requires_premium' ||
        track.playabilityStatus === 'requires_auth' ||
        track.playabilityStatus === 'unavailable'
      ) {
        audioEngine.stopAllEngines();
        setIsPlaying(false);
        setIsBuffering(false);
        const msg =
          track.playabilityStatus === 'requires_premium'
            ? `${track.title} requires an active provider Premium subscription.`
            : track.playabilityStatus === 'requires_auth'
              ? `Authorize ${track.provider === 'apple_music' ? 'Apple Music' : track.provider} in Settings to play full tracks.`
              : `This track cannot be streamed from ${track.provider}.`;
        setPlaybackError(msg);
        showToast(msg);
        return;
      }

      let resolvedUrl = track.streamUrl;
      if (track.provider === 'local') {
        const localUrl = await resolveLocalTrackStreamUrl(track.providerTrackId);
        if (!localUrl) {
          setIsPlaying(false);
          setIsBuffering(false);
          const msg = 'Local audio file is no longer in browser storage.';
          setPlaybackError(msg);
          showToast(msg);
          return;
        }
        resolvedUrl = localUrl;
      }

      if (!resolvedUrl && track.provider !== 'apple_music') {
        setIsPlaying(false);
        setIsBuffering(false);
        const msg = 'No playable stream endpoint available for this track.';
        setPlaybackError(msg);
        showToast(msg);
        return;
      }

      // Avoid retrying a recently failed song without skipping direct playback
      // for other songs in the queue.
      if (track.provider === 'youtube_music' &&
          Date.now() < (youtubeRetryAfterRef.current.get(track.providerTrackId) ?? 0) && useYouTubeFallback()) return;

      let fallbackTimer: number | undefined;
      if (track.provider === 'youtube_music') {
        fallbackTimer = window.setTimeout(() => {
          if (activeTrackRef.current === track) useYouTubeFallback();
        }, 15_000);
      }

      try {
        await audioEngine.playTrack(track, resolvedUrl || '');
        if (activeTrackRef.current !== track || embeddedRef.current) return;
        if (track.provider === 'youtube_music') youtubeRetryAfterRef.current.delete(track.providerTrackId);
        startedTrackRef.current = track;
        consecutiveFailuresRef.current = 0;
        recordPlay(track);
      } catch (err) {
        if (activeTrackRef.current !== track) return;
        if (activeTrackRef.current === track && useYouTubeFallback()) return;
        setIsPlaying(false);
        setIsBuffering(false);
        const msg = err instanceof Error ? err.message : 'Unable to start playback.';
        setPlaybackError(msg);
        showToast(msg);
      } finally {
        if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      }
    },
    [recordPlay, showToast, useYouTubeFallback],
  );

  const playTrack = useCallback(
    async (track: UnifiedTrack, newQueue?: UnifiedTrack[]) => {
      consecutiveFailuresRef.current = 0;
      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((t) => t.internalId === track.internalId);
        setQueue(newQueue);
        setCurrentIndex(idx >= 0 ? idx : 0);
      } else {
        const existingIdx = queueRef.current.findIndex((t) => t.internalId === track.internalId);
        if (existingIdx >= 0) {
          setCurrentIndex(existingIdx);
        } else {
          setQueue([track]);
          setCurrentIndex(0);
        }
      }
      await startPlaybackForTrack(track);
    },
    [startPlaybackForTrack],
  );

  const nextTrack = useCallback(async () => {
    const q = queueRef.current;
    if (q.length === 0) return;
    if (repeatRef.current === 'one' && indexRef.current >= 0) {
      await startPlaybackForTrack(q[indexRef.current]);
      return;
    }
    let nextIdx = indexRef.current + 1;
    if (shuffleRef.current && q.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * q.length);
      } while (nextIdx === indexRef.current);
    } else if (nextIdx >= q.length) {
      if (repeatRef.current === 'all') {
        nextIdx = 0;
      } else {
        setIsPlaying(false);
        return;
      }
    }
    setCurrentIndex(nextIdx);
    await startPlaybackForTrack(q[nextIdx]);
  }, [startPlaybackForTrack]);

  const prevTrack = useCallback(async () => {
    const q = queueRef.current;
    if (q.length === 0) return;
    if (currentTime > 4) {
      if (embeddedRef.current) youtubeController.current?.seekTo(0, true);
      else audioEngine.seekTo(0);
      return;
    }
    const prevIdx = indexRef.current <= 0 ? q.length - 1 : indexRef.current - 1;
    setCurrentIndex(prevIdx);
    await startPlaybackForTrack(q[prevIdx]);
  }, [currentTime, startPlaybackForTrack]);

  useEffect(() => {
    audioEngine.setCallbacks({
      onTimeUpdate: (time, dur) => {
        setCurrentTime(time);
        if (dur > 0) setDuration(dur);
      },
      onPlayStateChange: (playing) => {
        setIsPlaying(playing);
      },
      onBufferingChange: (buffering) => {
        setIsBuffering(buffering);
      },
      onTrackEnded: () => {
        if (repeatRef.current === 'one' || autoplayRef.current) {
          nextTrack().catch(() => {});
        } else {
          setIsPlaying(false);
        }
      },
      onError: (msg) => {
        if (useYouTubeFallback()) return;
        startedTrackRef.current = null;
        setPlaybackError(msg);
        showToast(msg);
        consecutiveFailuresRef.current += 1;
        if (
          autoplayRef.current &&
          queueRef.current.length > 1 &&
          consecutiveFailuresRef.current < 3
        ) {
          nextTrack().catch(() => {});
        }
      },
      onNext: () => {
        nextTrack().catch(() => {});
      },
      onPrev: () => {
        prevTrack().catch(() => {});
      },
      onPlayCommand: () => mediaCommandsRef.current?.play(),
      onPauseCommand: () => mediaCommandsRef.current?.pause(),
      onSeekCommand: (seconds) => mediaCommandsRef.current?.seek(seconds),
    });
  }, [nextTrack, prevTrack, showToast, useYouTubeFallback]);

  const togglePlay = useCallback(async () => {
    if (!currentTrack) return;
    // A restored queue has metadata but no initialized audio element.
    if (!embeddedRef.current && startedTrackRef.current !== currentTrack) {
      await startPlaybackForTrack(currentTrack);
      return;
    }
    if (embeddedRef.current) {
      if (isPlaying) youtubeController.current?.pauseVideo();
      else youtubeController.current?.playVideo();
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
    } else {
      try {
        await audioEngine.resume();
      } catch {
        await startPlaybackForTrack(currentTrack);
      }
    }
  }, [currentTrack, isPlaying, startPlaybackForTrack]);

  const seekTo = useCallback((seconds: number) => {
    if (embeddedRef.current) { youtubeController.current?.seekTo(seconds, true); return; }
    audioEngine.seekTo(seconds);
  }, []);

  const openYouTubePlayer = useCallback(() => {
    if (currentTrack?.provider !== 'youtube_music' || !/^[A-Za-z0-9_-]{11}$/.test(currentTrack.providerTrackId)) return;
    if (currentTrack.playabilityStatus !== 'playable' && currentTrack.playabilityStatus !== 'preview_only') return;
    if (embeddedRef.current && activeTrackRef.current === currentTrack) return;
    activeTrackRef.current = currentTrack;
    embeddedRef.current = false;
    startedTrackRef.current = null;
    embeddedRecordedRef.current = false;
    useYouTubeFallback();
  }, [currentTrack, useYouTubeFallback]);

  mediaCommandsRef.current = {
    play: () => { if (!isPlaying) togglePlay().catch(() => {}); },
    pause: () => {
      if (embeddedRef.current) youtubeController.current?.pauseVideo();
      else audioEngine.pause();
    },
    seek: seekTo,
  };

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    audioEngine.setVolume(clamped);
    audioEngine.setMuted(clamped === 0);
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    audioEngine.setMuted(nextMuted);
  }, [isMuted]);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback(
    (track: UnifiedTrack) => {
      setQueue((prev) => [...prev, track]);
      showToast(`Added "${track.title}" to queue`);
    },
    [showToast],
  );

  const removeFromQueue = useCallback((idx: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== idx));
    setCurrentIndex((prevIdx) => {
      if (idx < prevIdx) return prevIdx - 1;
      if (idx === prevIdx) return Math.max(0, prevIdx - 1);
      return prevIdx;
    });
  }, []);

  const clearQueue = useCallback(() => {
    if (currentTrack) {
      setQueue([currentTrack]);
      setCurrentIndex(0);
    } else {
      setQueue([]);
      setCurrentIndex(-1);
    }
  }, [currentTrack]);

  const value: PlayerContextValue = {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    isNowPlayingOpen,
    setIsNowPlayingOpen,
    isQueueOpen,
    setIsQueueOpen,
    playbackError,
    isYouTubePlayerOpen: embeddedTrack !== null,
    openYouTubePlayer,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    removeFromQueue,
    clearQueue,
  };

  return <PlayerContext.Provider value={value}>
    {children}
    {embeddedTrack && <YouTubePlayer key={embeddedTrack.providerTrackId} videoId={embeddedTrack.providerTrackId}
      title={embeddedTrack.title} controller={youtubeController} volume={volume} muted={isMuted}
      onTime={(time, length) => { setCurrentTime(time); if (length > 0) setDuration(length); }}
      onState={(state) => {
        if (state === 1 || state === 2 || state === 0) audioEngine.syncExternalPlayback(embeddedTrack, state === 1);
        if (state === 1) {
          startedTrackRef.current = embeddedTrack;
          setIsBuffering(false); setIsPlaying(true);
          if (!embeddedRecordedRef.current) { embeddedRecordedRef.current = true; recordPlay(embeddedTrack); }
          const player = youtubeController.current;
          player?.setVolume(Math.round(volume * 100));
          if (isMuted) player?.mute(); else player?.unMute();
        } else if (state === 2 || state === 0 || state === 5) {
          setIsBuffering(false); setIsPlaying(false);
          if (state === 0 && (repeatRef.current === 'one' || autoplayRef.current)) nextTrack().catch(() => {});
        } else if (state === 3) setIsBuffering(true);
      }}
      onError={() => { setIsBuffering(false); setIsPlaying(false); setPlaybackError('YouTube cannot play this video here.'); }}
      onBlocked={() => { setIsBuffering(false); setIsPlaying(false); }}
      onClose={() => { embeddedRef.current = false; startedTrackRef.current = null; setEmbeddedTrack(null); setIsPlaying(false); setIsBuffering(false); }}
    />}
  </PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
