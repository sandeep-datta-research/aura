import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deduplicateTracks,
  extractTrackVersionInfo,
  groupSearchTracks,
  scoreTrackPriority,
} from '../src/lib/format.ts';
import { findActiveLyricIndex, parseLrc } from '../src/lib/lyricsService.ts';
import { PROVIDER_CAPABILITIES } from '../src/providers/providerInterface.ts';
import { PROVIDER_ADAPTERS } from '../src/providers/providerRegistry.ts';
import type { UnifiedTrack } from '../src/types/music.ts';

function makeTrack(overrides: Partial<UnifiedTrack> = {}): UnifiedTrack {
  return {
    internalId: overrides.internalId || `audius:${Math.random()}`,
    provider: overrides.provider || 'audius',
    providerTrackId: overrides.providerTrackId || 't1',
    title: overrides.title || 'Midnight Echo',
    artist: overrides.artist || 'Luna Wave',
    durationSeconds: overrides.durationSeconds ?? 210,
    playabilityStatus: overrides.playabilityStatus || 'playable',
    streamUrl: overrides.streamUrl ?? 'https://example.com/stream.mp3',
    ...overrides,
  };
}

test('parseLrc parses timestamps, handles multi-tag lines, and sorts chronologically', () => {
  const raw = `
[00:12.50]First chorus line
[00:04.20][00:25.100]Repeated hook
[00:08.00]
invalid line without tag
  `;
  const lines = parseLrc(raw);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].text, 'Repeated hook');
  assert.ok(Math.abs(lines[0].timeSeconds - 4.2) < 0.001);
  assert.equal(lines[1].text, 'First chorus line');
  assert.ok(Math.abs(lines[1].timeSeconds - 12.5) < 0.001);
  assert.equal(lines[2].text, 'Repeated hook');
  assert.ok(Math.abs(lines[2].timeSeconds - 25.1) < 0.001);
});

test('findActiveLyricIndex tracks playback cursor accurately', () => {
  const lines = parseLrc('[00:05.00]Line A\n[00:10.00]Line B\n[00:15.00]Line C');
  assert.equal(findActiveLyricIndex(lines, 1.0), -1);
  assert.equal(findActiveLyricIndex(lines, 5.0), 0);
  assert.equal(findActiveLyricIndex(lines, 9.9), 1); // +0.15s lead window
  assert.equal(findActiveLyricIndex(lines, 16.2), 2);
});

test('extractTrackVersionInfo distinguishes originals from remixes and live edits', () => {
  const orig = extractTrackVersionInfo('Midnight City');
  assert.equal(orig.canonicalTitle, 'midnight city');
  assert.equal(orig.isAlternate, false);

  const remix = extractTrackVersionInfo('Midnight City (Eric Prydz Remix)');
  assert.equal(remix.canonicalTitle, 'midnight city');
  assert.equal(remix.versionLabel, 'Eric Prydz Remix');
  assert.equal(remix.isAlternate, true);

  const live = extractTrackVersionInfo('Midnight City - Live Version');
  assert.equal(live.canonicalTitle, 'midnight city');
  assert.equal(live.isAlternate, true);
});

test('groupSearchTracks promotes playable full-length originals over previews and groups alternates', () => {
  const spotifyPreview = makeTrack({
    internalId: 'spotify:sp1',
    provider: 'spotify',
    providerTrackId: 'sp1',
    title: 'Solar Drift',
    artist: 'Klara',
    durationSeconds: 30,
    playabilityStatus: 'preview_only',
  });
  const audiusRemix = makeTrack({
    internalId: 'audius:au2',
    provider: 'audius',
    providerTrackId: 'au2',
    title: 'Solar Drift (Acoustic Remix)',
    artist: 'Klara',
    durationSeconds: 205,
    playabilityStatus: 'playable',
  });
  const audiusOriginal = makeTrack({
    internalId: 'audius:au1',
    provider: 'audius',
    providerTrackId: 'au1',
    title: 'Solar Drift',
    artist: 'Klara',
    durationSeconds: 215,
    playabilityStatus: 'playable',
  });
  const unavailable = makeTrack({
    internalId: 'soundcloud:sc1',
    provider: 'soundcloud',
    providerTrackId: 'sc1',
    title: 'Solar Drift',
    artist: 'Klara',
    durationSeconds: 215,
    playabilityStatus: 'unavailable',
    streamUrl: undefined,
  });

  assert.ok(scoreTrackPriority(audiusOriginal) > scoreTrackPriority(spotifyPreview));

  const groups = groupSearchTracks([spotifyPreview, audiusRemix, unavailable, audiusOriginal]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].primary.internalId, 'audius:au1');
  assert.equal(groups[0].alternates.length, 3);
});

test('deduplicateTracks preserves distinct duration variants on the same provider', () => {
  const t1 = makeTrack({
    internalId: 'audius:1',
    providerTrackId: '1',
    title: 'Horizon',
    artist: 'Vega',
    durationSeconds: 180,
  });
  const t2 = makeTrack({
    internalId: 'audius:2',
    providerTrackId: '2',
    title: 'Horizon',
    artist: 'Vega',
    durationSeconds: 260,
  });
  const t1Dup = makeTrack({
    internalId: 'audius:3',
    providerTrackId: '3',
    title: 'Horizon',
    artist: 'Vega',
    durationSeconds: 181,
  });
  const out = deduplicateTracks([t1, t2, t1Dup]);
  assert.equal(out.length, 2);
});

test('provider capability & availability invariants enforce authorized streaming only', () => {
  assert.equal(PROVIDER_CAPABILITIES.audius.canStreamFullLength, true);
  assert.equal(PROVIDER_CAPABILITIES.internet_archive.canStreamFullLength, true);
  assert.equal(PROVIDER_CAPABILITIES.spotify.canStreamFullLength, false);
  assert.equal(PROVIDER_CAPABILITIES.spotify.canPreviewOnly, true);
  assert.equal(PROVIDER_CAPABILITIES.soundcloud.canStreamFullLength, false);
  assert.equal(PROVIDER_CAPABILITIES.jiosaavn.requiresCredentials, true);

  assert.equal(PROVIDER_ADAPTERS.audius.isAvailable({ connected: false, configured: false }), true);
  assert.equal(
    PROVIDER_ADAPTERS.internet_archive.isAvailable({ connected: false, configured: false }),
    true,
  );
  assert.equal(PROVIDER_ADAPTERS.jamendo.isAvailable({ connected: false, configured: false }), false);
  assert.equal(PROVIDER_ADAPTERS.jamendo.isAvailable({ connected: false, configured: true }), true);
  assert.equal(PROVIDER_ADAPTERS.jiosaavn.isAvailable({ connected: false, configured: false }), false);
  assert.equal(PROVIDER_ADAPTERS.spotify.isAvailable({ connected: false, configured: true }), false);
  assert.equal(PROVIDER_ADAPTERS.spotify.isAvailable({ connected: true, configured: true }), true);
});
