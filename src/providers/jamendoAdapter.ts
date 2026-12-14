import { fetchJsonWithTimeout, getCachedResult, runWithRateLimit, setCachedResult } from '../lib/providerCache';
import { isSafeHttpUrl } from '../lib/format';
import type { UnifiedAlbum, UnifiedArtist, UnifiedTrack } from '../types/music';
import {
  PROVIDER_CAPABILITIES,
  type MusicProviderAdapter,
  type ProviderSearchOutput,
} from './providerInterface';

interface JamendoTrackRaw {
  id: string;
  name?: string;
  duration?: number;
  artist_id?: string;
  artist_name?: string;
  album_name?: string;
  album_id?: string;
  album_image?: string;
  image?: string;
  audio?: string;
  audiodownload_allowed?: boolean;
  shareurl?: string;
  releasedate?: string;
  license_ccurl?: string;
  musicinfo?: { tags?: { genres?: string[] } };
}

interface JamendoArtistRaw {
  id: string;
  name?: string;
  image?: string;
  shareurl?: string;
}

interface JamendoAlbumRaw {
  id: string;
  name?: string;
  artist_name?: string;
  image?: string;
  releasedate?: string;
  shareurl?: string;
}

function normalizeJamendoTrack(raw: JamendoTrackRaw): UnifiedTrack {
  const artwork = isSafeHttpUrl(raw.album_image || raw.image)
    ? raw.album_image || raw.image
    : undefined;
  const stream = isSafeHttpUrl(raw.audio) ? raw.audio : undefined;
  return {
    internalId: `jamendo:${raw.id}`,
    provider: 'jamendo',
    providerTrackId: String(raw.id),
    title: raw.name?.trim() || 'Jamendo Track',
    artist: raw.artist_name?.trim() || 'Jamendo Artist',
    artistId: raw.artist_id ? String(raw.artist_id) : undefined,
    album: raw.album_name,
    albumId: raw.album_id ? String(raw.album_id) : undefined,
    artworkUrl: artwork,
    durationSeconds: Number(raw.duration) || 0,
    playabilityStatus: stream ? 'playable' : 'unavailable',
    streamUrl: stream,
    externalUrl: isSafeHttpUrl(raw.shareurl) ? raw.shareurl : undefined,
    genre: raw.musicinfo?.tags?.genres?.[0],
    releaseDate: raw.releasedate,
    licenseUrl: isSafeHttpUrl(raw.license_ccurl) ? raw.license_ccurl : undefined,
  };
}

export async function searchJamendo(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const clean = query.trim();
  if (!clean) return { tracks: [], artists: [], albums: [], playlists: [] };

  const cacheKey = `jamendo:search:${clean.toLowerCase()}`;
  const cached = getCachedResult<ProviderSearchOutput>(cacheKey);
  if (cached) return cached;

  const data = await runWithRateLimit(
    'jamendo',
    () =>
      fetchJsonWithTimeout<{
        tracks?: JamendoTrackRaw[];
        artists?: JamendoArtistRaw[];
        albums?: JamendoAlbumRaw[];
      }>(`/api/providers/jamendo/search?q=${encodeURIComponent(clean)}`, { signal }),
    220,
    signal,
  );

  const tracks = (data.tracks || []).map(normalizeJamendoTrack);
  const artists: UnifiedArtist[] = (data.artists || []).map((a) => ({
    internalId: `jamendo_artist:${a.id}`,
    provider: 'jamendo',
    providerArtistId: String(a.id),
    name: a.name || 'Jamendo Artist',
    artworkUrl: isSafeHttpUrl(a.image) ? a.image : undefined,
    externalUrl: isSafeHttpUrl(a.shareurl) ? a.shareurl : undefined,
  }));
  const albums: UnifiedAlbum[] = (data.albums || []).map((al) => ({
    internalId: `jamendo_album:${al.id}`,
    provider: 'jamendo',
    providerAlbumId: String(al.id),
    title: al.name || 'Jamendo Album',
    artist: al.artist_name || 'Jamendo Artist',
    artworkUrl: isSafeHttpUrl(al.image) ? al.image : undefined,
    releaseDate: al.releasedate,
    externalUrl: isSafeHttpUrl(al.shareurl) ? al.shareurl : undefined,
  }));

  const out: ProviderSearchOutput = { tracks, artists, albums, playlists: [] };
  setCachedResult(cacheKey, out);
  return out;
}

export async function getJamendoTrending(
  options: { genre?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const params = new URLSearchParams({ limit: String(options.limit ?? 12) });
  if (options.genre && options.genre !== 'All') params.set('genre', options.genre);
  const data = await fetchJsonWithTimeout<{ tracks?: JamendoTrackRaw[] }>(
    `/api/providers/jamendo/trending?${params.toString()}`,
    { signal },
  );
  return (data.tracks || []).map(normalizeJamendoTrack);
}

export const jamendoAdapter: MusicProviderAdapter = {
  id: 'jamendo',
  capabilities: PROVIDER_CAPABILITIES.jamendo,
  isAvailable: (status) => status.configured,
  search: searchJamendo,
  getTrending: getJamendoTrending,
  resolvePlayableSource: async (track) => track.streamUrl || null,
};
