import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Window as HappyWindow } from 'happy-dom';
import React, { act } from 'react';
import type { UnifiedTrack } from '../src/types/music';

const dom = new HappyWindow({ url: 'https://aura.example/' });
const mediaHandlers = new Map<string, (details?: { seekTime?: number }) => void>();
Object.defineProperty(dom.navigator, 'mediaSession', { value: {
  setActionHandler(action: string, handler: (details?: { seekTime?: number }) => void) { mediaHandlers.set(action, handler); },
  playbackState: 'none',
} });
for (const [key, value] of Object.entries({ window: dom, document: dom.document, navigator: dom.navigator, localStorage: dom.localStorage })) {
  Object.defineProperty(globalThis, key, { configurable: true, value });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const sources: string[] = [];
let rejectAudio = false;
class TestAudio extends EventTarget {
  src = '';
  preload = '';
  crossOrigin = '';
  volume = 1;
  currentTime = 0;
  duration = 120;
  async play() {
    sources.push(this.src);
    if (rejectAudio || !this.src) throw new Error('Audio unavailable');
    this.dispatchEvent(new Event('playing'));
  }
  pause() { this.dispatchEvent(new Event('pause')); }
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
}
Object.assign(globalThis, { Audio: TestAudio });
const commands: string[] = [];
class TestYouTubePlayer {
  constructor(_element: unknown, private options: { events: { onReady: (e: { target: TestYouTubePlayer }) => void; onStateChange: (e: { data: number }) => void } }) {
    queueMicrotask(() => options.events.onReady({ target: this }));
  }
  playVideo() { commands.push('play'); this.options.events.onStateChange({ data: 1 }); }
  pauseVideo() { commands.push('pause'); this.options.events.onStateChange({ data: 2 }); }
  seekTo(seconds: number) { commands.push(`seek:${seconds}`); }
  setVolume() {}
  mute() {}
  unMute() {}
  getCurrentTime() { return 0; }
  getDuration() { return 120; }
  destroy() {}
}
Object.assign(dom, { YT: { Player: TestYouTubePlayer } });

const { createRoot } = await import('react-dom/client');
const { AuraContext } = await import('../src/context/AuraContext');
const { PlayerProvider, usePlayer } = await import('../src/context/PlayerContext');
const track: UnifiedTrack = {
  internalId: 'youtube_music:40Ds15HK3Io', provider: 'youtube_music', providerTrackId: '40Ds15HK3Io',
  title: 'Test song', artist: 'Artist', durationSeconds: 120, playabilityStatus: 'playable',
  streamUrl: '/api/providers/youtube_music/stream/40Ds15HK3Io',
};
let player: ReturnType<typeof usePlayer>;
function Probe() { player = usePlayer(); return null; }
async function mountRestoredPlayer() {
  dom.localStorage.setItem('aura_player_queue_v1', JSON.stringify({ queue: [track], currentIndex: 0, volume: 0.8, repeat: 'off' }));
  const host = dom.document.createElement('div');
  dom.document.body.appendChild(host);
  const root = createRoot(host as unknown as HTMLElement);
  const aura = { preferences: { defaultShuffle: false, defaultRepeat: 'off', autoplay: true, eqEnabled: false, eqBands: [0, 0, 0, 0, 0], normalizeVolume: false }, recordPlay() {}, showToast() {} };
  await act(async () => root.render(React.createElement(AuraContext.Provider, { value: aura as never },
    React.createElement(PlayerProvider, null, React.createElement(Probe)))));
  return { host, async close() { await act(async () => root.unmount()); host.remove(); } };
}

test('restored queue initializes the audio source before playing', async () => {
  const mounted = await mountRestoredPlayer();
  try {
    await act(async () => { await player.togglePlay(); });
    assert.equal(sources.at(-1), track.streamUrl);
    assert.equal(player!.isPlaying, true);
  } finally { await mounted.close(); }
});

test('failed direct playback switches to the visible player and routes controls', async () => {
  rejectAudio = true;
  const mounted = await mountRestoredPlayer();
  try {
    await act(async () => { await player.togglePlay(); });
    assert.ok(mounted.host.querySelector('[aria-label="YouTube playback"]'));
    assert.equal(player!.isPlaying, true);
    await act(async () => { player.seekTo(25); await player.togglePlay(); });
    assert.ok(commands.includes('seek:25'));
    assert.equal(commands.at(-1), 'pause');
    assert.equal(player!.isPlaying, false);
    await act(async () => { mediaHandlers.get('play')?.(); });
    assert.equal(player!.isPlaying, true);
    await act(async () => { mediaHandlers.get('seekto')?.({ seekTime: 42 }); mediaHandlers.get('pause')?.(); });
    assert.ok(commands.includes('seek:42'));
    assert.equal(player!.isPlaying, false);
  } finally { rejectAudio = false; await mounted.close(); }
});

test('the visible player can be opened directly for a restored song', async () => {
  const mounted = await mountRestoredPlayer();
  const previousSources = sources.length;
  try {
    await act(async () => { player.openYouTubePlayer(); });
    assert.ok(mounted.host.querySelector('[aria-label="YouTube playback"]'));
    assert.equal(player!.isYouTubePlayerOpen, true);
    assert.equal(sources.length, previousSources);
  } finally { await mounted.close(); }
});

test('a failed song does not prevent direct playback of the next song', async () => {
  const mounted = await mountRestoredPlayer();
  const next: UnifiedTrack = {
    ...track,
    internalId: 'youtube_music:bNCbFsObsk0',
    providerTrackId: 'bNCbFsObsk0',
    streamUrl: '/api/providers/youtube_music/stream/bNCbFsObsk0',
  };
  try {
    rejectAudio = true;
    await act(async () => { await player.togglePlay(); });
    assert.equal(player!.isYouTubePlayerOpen, true);
    rejectAudio = false;
    await act(async () => { await player.playTrack(next); });
    assert.equal(sources.at(-1), next.streamUrl);
    assert.equal(player!.isYouTubePlayerOpen, false);
    assert.equal(player!.isPlaying, true);
  } finally { rejectAudio = false; await mounted.close(); }
});

after(async () => {
  const { getApps, deleteApp } = await import('firebase/app');
  await Promise.all(getApps().map(deleteApp));
  dom.close();
});
