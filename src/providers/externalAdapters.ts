import type {
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedPlaylist,
  UnifiedTrack,
} from '../types/music';
import { isSafeHttpUrl } from '../lib/format';

interface YouTubeMusicTrackRaw {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  durationSeconds?: number;
  externalUrl?: string;
}

export async function searchYouTubeMusic(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const response = await fetch(
    `/api/providers/youtube_music/search?q=${encodeURIComponent(query)}`,
    { credentials: 'include', signal },
  );
  if (!response.ok) {
    if (response.status === 503) throw new Error('YouTube Music is not configured on this AURA deployment.');
    throw new Error('YouTube Music search failed.');
  }
  const data = (await response.json()) as { tracks?: YouTubeMusicTrackRaw[] };
  const tracks: UnifiedTrack[] = (data.tracks || []).map((track) => ({
    internalId: `youtube_music:${track.id}`,
    provider: 'youtube_music',
    providerTrackId: track.id,
    title: track.title,
    artist: track.artist || 'YouTube Music',
    album: track.album,
    artworkUrl: isSafeHttpUrl(track.artworkUrl) ? track.artworkUrl : undefined,
    durationSeconds: Math.max(0, track.durationSeconds || 0),
    playabilityStatus: 'playable',
    streamUrl: `/api/providers/youtube_music/stream/${encodeURIComponent(track.id)}`,
    externalUrl: track.externalUrl || `https://music.youtube.com/watch?v=${encodeURIComponent(track.id)}`,
  }));
  return { tracks, artists: [], albums: [], playlists: [] };
}

export interface ProviderSearchOutput {
  tracks: UnifiedTrack[];
  artists: UnifiedArtist[];
  albums: UnifiedAlbum[];
  playlists: UnifiedPlaylist[];
}

export function searchLocalTracks(
  query: string,
  localTracks: UnifiedTrack[],
): ProviderSearchOutput {
  const q = query.trim().toLowerCase();
  const matched = localTracks.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      (t.album && t.album.toLowerCase().includes(q)),
  );
  return {
    tracks: matched,
    artists: [],
    albums: [],
    playlists: [],
  };
}

interface SpotifyImage {
  url: string;
}

interface SpotifyTrackRaw {
  id: string;
  name: string;
  duration_ms: number;
  preview_url: string | null;
  external_urls?: { spotify?: string };
  artists?: { id: string; name: string }[];
  album?: { id: string; name: string; images?: SpotifyImage[]; release_date?: string };
}

export async function searchSpotify(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const resp = await fetch(`/api/providers/spotify/search?q=${encodeURIComponent(query)}`, {
    credentials: 'include',
    signal,
  });
  if (resp.status === 401) {
    throw new Error('Spotify is not connected.');
  }
  if (!resp.ok) {
    throw new Error('Spotify search failed.');
  }
  const data = (await resp.json()) as {
    product?: string;
    tracks?: { items?: SpotifyTrackRaw[] };
    artists?: {
      items?: {
        id: string;
        name: string;
        images?: SpotifyImage[];
        followers?: { total?: number };
        external_urls?: { spotify?: string };
      }[];
    };
    albums?: {
      items?: {
        id: string;
        name: string;
        artists?: { name: string }[];
        images?: SpotifyImage[];
        total_tracks?: number;
        release_date?: string;
        external_urls?: { spotify?: string };
      }[];
    };
    playlists?: {
      items?: {
        id: string;
        name: string;
        description?: string;
        owner?: { display_name?: string };
        images?: SpotifyImage[];
        tracks?: { total?: number };
        external_urls?: { spotify?: string };
      }[];
    };
  };

  const isPremium = data.product === 'premium';

  const tracks: UnifiedTrack[] = (data.tracks?.items || []).map((t) => {
    const hasPreview = Boolean(t.preview_url);
    return {
      internalId: `spotify:${t.id}`,
      provider: 'spotify',
      providerTrackId: t.id,
      title: t.name,
      artist: t.artists?.map((a) => a.name).join(', ') || 'Spotify Artist',
      artistId: t.artists?.[0]?.id,
      album: t.album?.name,
      artworkUrl: isSafeHttpUrl(t.album?.images?.[0]?.url) ? t.album?.images?.[0]?.url : undefined,
      durationSeconds: Math.round((t.duration_ms || 0) / 1000),
      playabilityStatus: hasPreview
        ? 'preview_only'
        : isPremium
          ? 'requires_auth'
          : 'requires_premium',
      streamUrl: t.preview_url || undefined,
      externalUrl: t.external_urls?.spotify,
      releaseDate: t.album?.release_date,
    };
  });

  const artists: UnifiedArtist[] = (data.artists?.items || []).map((a) => ({
    internalId: `spotify_artist:${a.id}`,
    provider: 'spotify',
    providerArtistId: a.id,
    name: a.name,
    artworkUrl: isSafeHttpUrl(a.images?.[0]?.url) ? a.images?.[0]?.url : undefined,
    followerCount: a.followers?.total,
    externalUrl: a.external_urls?.spotify,
  }));

  const albums: UnifiedAlbum[] = (data.albums?.items || []).map((al) => ({
    internalId: `spotify_album:${al.id}`,
    provider: 'spotify',
    providerAlbumId: al.id,
    title: al.name,
    artist: al.artists?.map((a) => a.name).join(', ') || 'Spotify Artist',
    artworkUrl: isSafeHttpUrl(al.images?.[0]?.url) ? al.images?.[0]?.url : undefined,
    trackCount: al.total_tracks,
    releaseDate: al.release_date,
    externalUrl: al.external_urls?.spotify,
  }));

  const playlists: UnifiedPlaylist[] = (data.playlists?.items || [])
    .filter(Boolean)
    .map((pl) => ({
      internalId: `spotify_playlist:${pl.id}`,
      provider: 'spotify',
      providerPlaylistId: pl.id,
      title: pl.name,
      creator: pl.owner?.display_name || 'Spotify',
      description: pl.description,
      artworkUrl: isSafeHttpUrl(pl.images?.[0]?.url) ? pl.images?.[0]?.url : undefined,
      trackCount: pl.tracks?.total ?? 0,
      externalUrl: pl.external_urls?.spotify,
    }));

  return { tracks, artists, albums, playlists };
}

export async function searchSoundCloud(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchOutput> {
  const resp = await fetch(`/api/providers/soundcloud/search?q=${encodeURIComponent(query)}`, {
    credentials: 'include',
    signal,
  });
  if (resp.status === 401) {
    throw new Error('SoundCloud is not connected.');
  }
  if (!resp.ok) {
    throw new Error('SoundCloud search failed.');
  }
  const items = (await resp.json()) as {
    id: number;
    title?: string;
    duration?: number;
    artwork_url?: string;
    permalink_url?: string;
    genre?: string;
    access?: string;
    user?: { id: number; username?: string; avatar_url?: string };
  }[];

  const tracks: UnifiedTrack[] = (items || []).map((t) => ({
    internalId: `soundcloud:${t.id}`,
    provider: 'soundcloud',
    providerTrackId: String(t.id),
    title: t.title || 'SoundCloud Track',
    artist: t.user?.username || 'SoundCloud Creator',
    artistId: t.user?.id ? String(t.user.id) : undefined,
    artworkUrl: isSafeHttpUrl(t.artwork_url || t.user?.avatar_url)
      ? (t.artwork_url || t.user?.avatar_url)?.replace('-large.', '-t500x500.')
      : undefined,
    durationSeconds: Math.round((t.duration || 0) / 1000),
    playabilityStatus: t.access === 'playable' ? 'requires_auth' : 'unavailable',
    externalUrl: t.permalink_url,
    genre: t.genre,
  }));

  return { tracks, artists: [], albums: [], playlists: [] };
}

interface MusicKitGlobal {
  configure: (config: { developerToken: string; app: { name: string; build: string } }) => Promise<unknown>;
  getInstance: () => {
    isAuthorized: boolean;
    authorize: () => Promise<string>;
    unauthorize: () => Promise<void>;
    api: {
      music: (
        path: string,
        queryParameters?: Record<string, string>,
      ) => Promise<{
        data: {
          results?: {
            songs?: {
              data?: {
                id: string;
                attributes: {
                  name: string;
                  artistName: string;
                  albumName?: string;
                  durationInMillis?: number;
                  artwork?: { url: string };
                  previews?: { url: string }[];
                  url?: string;
                  genreNames?: string[];
                  releaseDate?: string;
                };
              }[];
            };
          };
        };
      }>;
    };
  };
}

let musicKitLoadPromise: Promise<MusicKitGlobal | null> | null = null;

export function loadMusicKitScript(): Promise<MusicKitGlobal | null> {
  if (musicKitLoadPromise) return musicKitLoadPromise;
  musicKitLoadPromise = new Promise((resolve) => {
    const win = window as unknown as { MusicKit?: MusicKitGlobal };
    if (win.MusicKit) {
      resolve(win.MusicKit);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
    script.async = true;
    script.onload = () => resolve(win.MusicKit ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return musicKitLoadPromise;
}

export async function searchAppleMusic(query: string): Promise<ProviderSearchOutput> {
  const win = window as unknown as { MusicKit?: MusicKitGlobal };
  if (!win.MusicKit) {
    throw new Error('Apple MusicKit is not initialized.');
  }
  const mk = win.MusicKit.getInstance();
  const res = await mk.api.music('/v1/catalog/us/search', {
    term: query,
    types: 'songs',
    limit: '15',
  });
  const songs = res.data?.results?.songs?.data || [];
  const tracks: UnifiedTrack[] = songs.map((s) => {
    const previewUrl = s.attributes.previews?.[0]?.url;
    const artUrl = s.attributes.artwork?.url
      ?.replace('{w}', '500')
      .replace('{h}', '500');
    return {
      internalId: `apple_music:${s.id}`,
      provider: 'apple_music',
      providerTrackId: s.id,
      title: s.attributes.name,
      artist: s.attributes.artistName,
      album: s.attributes.albumName,
      artworkUrl: isSafeHttpUrl(artUrl) ? artUrl : undefined,
      durationSeconds: Math.round((s.attributes.durationInMillis || 0) / 1000),
      playabilityStatus: mk.isAuthorized
        ? 'playable'
        : previewUrl
          ? 'preview_only'
          : 'requires_auth',
      streamUrl: previewUrl,
      externalUrl: s.attributes.url,
      genre: s.attributes.genreNames?.[0],
      releaseDate: s.attributes.releaseDate,
    };
  });
  return { tracks, artists: [], albums: [], playlists: [] };
}
