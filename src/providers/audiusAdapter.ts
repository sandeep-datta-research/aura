import type {
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedPlaylist,
  UnifiedTrack,
} from '../types/music';
import { isSafeHttpUrl } from '../lib/format';

const AUDIUS_API_BASE = 'https://api.audius.co/v1';
const APP_NAME = 'AURA';

interface AudiusArtwork {
  '150x150'?: string;
  '480x480'?: string;
  '1000x1000'?: string;
}

interface AudiusUser {
  id: string;
  name?: string;
  handle?: string;
  follower_count?: number;
  profile_picture?: AudiusArtwork;
}

interface AudiusTrackRaw {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  release_date?: string;
  play_count?: number;
  permalink?: string;
  is_streamable?: boolean;
  artwork?: AudiusArtwork;
  user?: AudiusUser;
}

interface AudiusPlaylistRaw {
  id: string;
  playlist_name?: string;
  description?: string;
  is_album?: boolean;
  track_count?: number;
  permalink?: string;
  release_date?: string;
  artwork?: AudiusArtwork;
  user?: AudiusUser;
  tracks?: AudiusTrackRaw[];
}

function pickArtwork(art?: AudiusArtwork): string | undefined {
  if (!art) return undefined;
  const candidate = art['480x480'] || art['1000x1000'] || art['150x150'];
  return isSafeHttpUrl(candidate) ? candidate : undefined;
}

export function normalizeAudiusTrack(raw: AudiusTrackRaw): UnifiedTrack {
  const artistName = raw.user?.name || raw.user?.handle || 'Independent Artist';
  const permalink = raw.permalink
    ? `https://audius.co${raw.permalink}`
    : `https://audius.co/tracks/${raw.id}`;

  const playable = raw.is_streamable !== false;

  return {
    internalId: `audius:${raw.id}`,
    provider: 'audius',
    providerTrackId: raw.id,
    title: raw.title?.trim() || 'Untitled Track',
    artist: artistName,
    artistId: raw.user?.id,
    album: raw.genre ? `${raw.genre} Single` : 'Audius Stream',
    artworkUrl: pickArtwork(raw.artwork) || pickArtwork(raw.user?.profile_picture),
    durationSeconds: Number(raw.duration) || 0,
    playabilityStatus: playable ? 'playable' : 'unavailable',
    streamUrl: playable
      ? `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(raw.id)}/stream?app_name=${APP_NAME}`
      : undefined,
    externalUrl: permalink,
    genre: raw.genre,
    releaseDate: raw.release_date,
    playCount: raw.play_count,
  };
}

export function normalizeAudiusArtist(raw: AudiusUser): UnifiedArtist {
  return {
    internalId: `audius_artist:${raw.id}`,
    provider: 'audius',
    providerArtistId: raw.id,
    name: raw.name?.trim() || raw.handle || 'Audius Artist',
    handle: raw.handle ? `@${raw.handle}` : undefined,
    artworkUrl: pickArtwork(raw.profile_picture),
    followerCount: raw.follower_count,
    externalUrl: raw.handle ? `https://audius.co/${raw.handle}` : undefined,
  };
}

export function normalizeAudiusPlaylist(raw: AudiusPlaylistRaw): UnifiedPlaylist {
  return {
    internalId: `audius_playlist:${raw.id}`,
    provider: 'audius',
    providerPlaylistId: raw.id,
    title: raw.playlist_name?.trim() || 'Untitled Collection',
    creator: raw.user?.name || raw.user?.handle || 'Audius Curator',
    description: raw.description,
    artworkUrl: pickArtwork(raw.artwork),
    trackCount: raw.track_count ?? raw.tracks?.length ?? 0,
    externalUrl: raw.permalink ? `https://audius.co${raw.permalink}` : undefined,
    tracks: raw.tracks ? raw.tracks.map(normalizeAudiusTrack) : undefined,
  };
}

async function fetchAudiusJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const separator = path.includes('?') ? '&' : '?';
  const url = `${AUDIUS_API_BASE}${path}${separator}app_name=${APP_NAME}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (res.status === 429) {
    throw new Error('Audius rate limit reached. Please wait a moment and try again.');
  }
  if (!res.ok) {
    throw new Error(`Audius request failed (${res.status}).`);
  }
  const json = (await res.json()) as { data?: T };
  return (json.data ?? ([] as unknown as T));
}

export async function getAudiusTrendingTracks(
  options: { genre?: string; time?: 'week' | 'month' | 'allTime'; limit?: number } = {},
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const params = new URLSearchParams();
  if (options.genre && options.genre !== 'All') params.set('genre', options.genre);
  if (options.time) params.set('time', options.time);
  const raw = await fetchAudiusJson<AudiusTrackRaw[]>(
    `/tracks/trending?${params.toString()}`,
    signal,
  );
  const limit = options.limit ?? 20;
  return (raw || []).slice(0, limit).map(normalizeAudiusTrack);
}

export async function getAudiusUndergroundTracks(
  limit = 12,
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const raw = await fetchAudiusJson<AudiusTrackRaw[]>(
    '/tracks/trending/underground',
    signal,
  );
  return (raw || []).slice(0, limit).map(normalizeAudiusTrack);
}

export async function getAudiusTrendingPlaylists(
  limit = 8,
  signal?: AbortSignal,
): Promise<UnifiedPlaylist[]> {
  const raw = await fetchAudiusJson<AudiusPlaylistRaw[]>(
    '/playlists/trending?time=week',
    signal,
  );
  return (raw || []).slice(0, limit).map(normalizeAudiusPlaylist);
}

export async function getAudiusPlaylistTracks(
  playlistId: string,
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const raw = await fetchAudiusJson<AudiusTrackRaw[]>(
    `/playlists/${encodeURIComponent(playlistId)}/tracks`,
    signal,
  );
  return (raw || []).map(normalizeAudiusTrack);
}

export async function getAudiusArtistTracks(
  artistId: string,
  signal?: AbortSignal,
): Promise<UnifiedTrack[]> {
  const raw = await fetchAudiusJson<AudiusTrackRaw[]>(
    `/users/${encodeURIComponent(artistId)}/tracks?limit=25`,
    signal,
  );
  return (raw || []).map(normalizeAudiusTrack);
}

export function deriveArtistsFromTracks(tracks: UnifiedTrack[]): UnifiedArtist[] {
  const map = new Map<string, UnifiedArtist>();
  for (const track of tracks) {
    const key = track.artistId || track.artist.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        internalId: `audius_artist:${track.artistId || key}`,
        provider: 'audius',
        providerArtistId: track.artistId || key,
        name: track.artist,
        artworkUrl: track.artworkUrl,
        externalUrl: track.externalUrl,
      });
    }
  }
  return Array.from(map.values());
}

export async function searchAudiusAll(
  query: string,
  signal?: AbortSignal,
): Promise<{
  tracks: UnifiedTrack[];
  artists: UnifiedArtist[];
  albums: UnifiedAlbum[];
  playlists: UnifiedPlaylist[];
}> {
  const encoded = encodeURIComponent(query.trim());
  const [tracksRes, usersRes, playlistsRes] = await Promise.allSettled([
    fetchAudiusJson<AudiusTrackRaw[]>(`/tracks/search?query=${encoded}`, signal),
    fetchAudiusJson<AudiusUser[]>(`/users/search?query=${encoded}`, signal),
    fetchAudiusJson<AudiusPlaylistRaw[]>(`/playlists/search?query=${encoded}`, signal),
  ]);

  const tracks =
    tracksRes.status === 'fulfilled'
      ? (tracksRes.value || []).slice(0, 24).map(normalizeAudiusTrack)
      : [];

  const artists =
    usersRes.status === 'fulfilled'
      ? (usersRes.value || []).slice(0, 12).map(normalizeAudiusArtist)
      : [];

  const rawPlaylists =
    playlistsRes.status === 'fulfilled' ? playlistsRes.value || [] : [];

  const albums: UnifiedAlbum[] = rawPlaylists
    .filter((p) => p.is_album)
    .slice(0, 12)
    .map((p) => ({
      internalId: `audius_album:${p.id}`,
      provider: 'audius',
      providerAlbumId: p.id,
      title: p.playlist_name?.trim() || 'Untitled Album',
      artist: p.user?.name || p.user?.handle || 'Audius Artist',
      artworkUrl: pickArtwork(p.artwork),
      trackCount: p.track_count ?? 0,
      releaseDate: p.release_date,
      externalUrl: p.permalink ? `https://audius.co${p.permalink}` : undefined,
    }));

  const playlists: UnifiedPlaylist[] = rawPlaylists
    .filter((p) => !p.is_album)
    .slice(0, 12)
    .map(normalizeAudiusPlaylist);

  if (
    tracksRes.status === 'rejected' &&
    usersRes.status === 'rejected' &&
    playlistsRes.status === 'rejected'
  ) {
    throw tracksRes.reason;
  }

  return { tracks, artists, albums, playlists };
}
