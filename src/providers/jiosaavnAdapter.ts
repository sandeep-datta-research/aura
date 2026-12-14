import { fetchJsonWithTimeout, getCachedResult, runWithRateLimit, setCachedResult } from '../lib/providerCache';
import { isSafeHttpUrl } from '../lib/format';
import type { PlayabilityStatus, UnifiedTrack } from '../types/music';
import {
  PROVIDER_CAPABILITIES,
  type MusicProviderAdapter,
  type ProviderSearchOutput,
} from './providerInterface';

interface JioSaavnAuthorizedTrackRaw {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  durationSeconds?: number;
  streamUrl?: string;
  externalUrl?: string;
  playabilityStatus?: PlayabilityStatus;
  releaseDate?: string;
}

export async function searchJioSaavn(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const clean = query.trim();
  if (!clean) return { tracks: [], artists: [], albums: [], playlists: [] };

  const cacheKey = `jiosaavn:search:${clean.toLowerCase()}`;
  const cached = getCachedResult<ProviderSearchOutput>(cacheKey);
  if (cached) return cached;

  const data = await runWithRateLimit(
    'jiosaavn',
    () =>
      fetchJsonWithTimeout<{ tracks?: JioSaavnAuthorizedTrackRaw[] }>(
        `/api/providers/jiosaavn/search?q=${encodeURIComponent(clean)}`,
        { signal },
      ),
    250,
    signal,
  );

  const tracks: UnifiedTrack[] = (data.tracks || []).map((t) => {
    const safeStream = isSafeHttpUrl(t.streamUrl) ? t.streamUrl : undefined;
    return {
      internalId: `jiosaavn:${t.id}`,
      provider: 'jiosaavn',
      providerTrackId: String(t.id),
      title: t.title || 'JioSaavn Track',
      artist: t.artist || 'JioSaavn Artist',
      album: t.album,
      artworkUrl: isSafeHttpUrl(t.artworkUrl) ? t.artworkUrl : undefined,
      durationSeconds: Number(t.durationSeconds) || 0,
      playabilityStatus: t.playabilityStatus ?? (safeStream ? 'playable' : 'unavailable'),
      streamUrl: safeStream,
      externalUrl: isSafeHttpUrl(t.externalUrl) ? t.externalUrl : undefined,
      releaseDate: t.releaseDate,
    };
  });

  const out: ProviderSearchOutput = { tracks, artists: [], albums: [], playlists: [] };
  setCachedResult(cacheKey, out);
  return out;
}

export const jiosaavnAdapter: MusicProviderAdapter = {
  id: 'jiosaavn',
  capabilities: PROVIDER_CAPABILITIES.jiosaavn,
  isAvailable: (status) => status.configured,
  search: searchJioSaavn,
  resolvePlayableSource: async (track) => track.streamUrl || null,
};
