import { fetchJsonWithTimeout, getCachedResult, runWithRateLimit, setCachedResult } from '../lib/providerCache';
import { isSafeHttpUrl } from '../lib/format';
import type { UnifiedAlbum, UnifiedArtist, UnifiedTrack } from '../types/music';
import {
  PROVIDER_CAPABILITIES,
  type MusicProviderAdapter,
  type ProviderSearchOutput,
} from './providerInterface';

interface ArchiveTrackPayload {
  identifier: string;
  fileName: string;
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  streamUrl: string;
  artworkUrl?: string;
  externalUrl: string;
  genre?: string;
  releaseDate?: string;
  licenseUrl?: string;
  downloads?: number;
}

interface ArchiveSearchResponse {
  tracks: ArchiveTrackPayload[];
  albums: {
    identifier: string;
    title: string;
    artist: string;
    artworkUrl?: string;
    releaseDate?: string;
    externalUrl: string;
    trackCount?: number;
  }[];
  artists: {
    id: string;
    name: string;
    artworkUrl?: string;
    externalUrl?: string;
  }[];
}

function normalizeArchiveTrack(raw: ArchiveTrackPayload): UnifiedTrack {
  const trackKey = `${raw.identifier}/${raw.fileName}`;
  return {
    internalId: `internet_archive:${trackKey}`,
    provider: 'internet_archive',
    providerTrackId: trackKey,
    title: raw.title || 'Archive Recording',
    artist: raw.artist || 'Internet Archive Contributor',
    artistId: raw.artist ? encodeURIComponent(raw.artist.toLowerCase()) : undefined,
    album: raw.album,
    albumId: raw.identifier,
    artworkUrl: isSafeHttpUrl(raw.artworkUrl) ? raw.artworkUrl : undefined,
    durationSeconds: Number(raw.durationSeconds) || 0,
    playabilityStatus: isSafeHttpUrl(raw.streamUrl) ? 'playable' : 'unavailable',
    streamUrl: isSafeHttpUrl(raw.streamUrl) ? raw.streamUrl : undefined,
    externalUrl: isSafeHttpUrl(raw.externalUrl) ? raw.externalUrl : undefined,
    genre: raw.genre,
    releaseDate: raw.releaseDate,
    playCount: raw.downloads,
    licenseUrl: isSafeHttpUrl(raw.licenseUrl) ? raw.licenseUrl : undefined,
  };
}

export async function searchInternetArchive(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const clean = query.trim();
  if (!clean) return { tracks: [], artists: [], albums: [], playlists: [] };

  const cacheKey = `archive:search:${clean.toLowerCase()}`;
  const cached = getCachedResult<ProviderSearchOutput>(cacheKey);
  if (cached) return cached;

  const data = await runWithRateLimit(
    'internet_archive',
    () =>
      fetchJsonWithTimeout<ArchiveSearchResponse>(
        `/api/providers/archive/search?q=${encodeURIComponent(clean)}`,
        { signal },
        14000,
      ),
    250,
    signal,
  );

  const tracks = (data.tracks || []).map(normalizeArchiveTrack);
  const albums: UnifiedAlbum[] = (data.albums || []).map((al) => ({
    internalId: `internet_archive_album:${al.identifier}`,
    provider: 'internet_archive',
    providerAlbumId: al.identifier,
    title: al.title,
    artist: al.artist,
    artworkUrl: isSafeHttpUrl(al.artworkUrl) ? al.artworkUrl : undefined,
    trackCount: al.trackCount,
    releaseDate: al.releaseDate,
    externalUrl: isSafeHttpUrl(al.externalUrl) ? al.externalUrl : undefined,
  }));

  const artists: UnifiedArtist[] = (data.artists || []).map((ar) => ({
    internalId: `internet_archive_artist:${ar.id}`,
    provider: 'internet_archive',
    providerArtistId: ar.id,
    name: ar.name,
    artworkUrl: isSafeHttpUrl(ar.artworkUrl) ? ar.artworkUrl : undefined,
    externalUrl: isSafeHttpUrl(ar.externalUrl) ? ar.externalUrl : undefined,
  }));

  const out: ProviderSearchOutput = { tracks, artists, albums, playlists: [] };
  setCachedResult(cacheKey, out);
  return out;
}

export async function getInternetArchiveFeatured(
  options: { genre?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const genre = options.genre && options.genre !== 'All' ? options.genre : '';
  const limit = options.limit ?? 12;
  const cacheKey = `archive:featured:${genre.toLowerCase()}:${limit}`;
  const cached = getCachedResult<UnifiedTrack[]>(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({ limit: String(limit) });
  if (genre) params.set('genre', genre);

  const data = await runWithRateLimit(
    'internet_archive',
    () =>
      fetchJsonWithTimeout<{ tracks: ArchiveTrackPayload[] }>(
        `/api/providers/archive/trending?${params.toString()}`,
        { signal },
        14000,
      ),
    250,
    signal,
  );

  const tracks = (data.tracks || []).map(normalizeArchiveTrack);
  setCachedResult(cacheKey, tracks, 5 * 60 * 1000);
  return tracks;
}

export async function getInternetArchiveAlbumTracks(
  identifier: string,
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const cacheKey = `archive:album:${identifier}`;
  const cached = getCachedResult<UnifiedTrack[]>(cacheKey);
  if (cached) return cached;

  const data = await fetchJsonWithTimeout<{ tracks: ArchiveTrackPayload[] }>(
    `/api/providers/archive/metadata/${encodeURIComponent(identifier)}`,
    { signal },
    12000,
  );
  const tracks = (data.tracks || []).map(normalizeArchiveTrack);
  setCachedResult(cacheKey, tracks, 5 * 60 * 1000);
  return tracks;
}

export const internetArchiveAdapter: MusicProviderAdapter = {
  id: 'internet_archive',
  capabilities: PROVIDER_CAPABILITIES.internet_archive,
  isAvailable: () => true,
  search: searchInternetArchive,
  getTrending: getInternetArchiveFeatured,
  getAlbumTracks: getInternetArchiveAlbumTracks,
  resolvePlayableSource: async (track) => track.streamUrl || null,
};
