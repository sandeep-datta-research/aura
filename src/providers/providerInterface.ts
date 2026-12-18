import type {
  ProviderCapabilities,
  ProviderId,
  ProviderStatusInfo,
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedPlaylist,
  UnifiedTrack,
} from '../types/music';

export interface ProviderSearchOutput {
  tracks: UnifiedTrack[];
  artists: UnifiedArtist[];
  albums: UnifiedAlbum[];
  playlists: UnifiedPlaylist[];
}

export interface MusicProviderAdapter {
  readonly id: ProviderId;
  readonly capabilities: ProviderCapabilities;
  isAvailable(status: ProviderStatusInfo): boolean;
  search(query: string, signal?: AbortSignal): Promise<ProviderSearchOutput>;
  getTrending?(
    options?: { genre?: string; time?: 'week' | 'month' | 'allTime'; limit?: number },
    signal?: AbortSignal,
  ): Promise<UnifiedTrack[]>;
  getArtistTracks?(artistId: string, signal?: AbortSignal): Promise<UnifiedTrack[]>;
  getAlbumTracks?(albumId: string, signal?: AbortSignal): Promise<UnifiedTrack[]>;
  getPlaylistTracks?(playlistId: string, signal?: AbortSignal): Promise<UnifiedTrack[]>;
  resolvePlayableSource?(track: UnifiedTrack, signal?: AbortSignal): Promise<string | null>;
}

export const PROVIDER_CAPABILITIES: Record<ProviderId, ProviderCapabilities> = {
  audius: {
    id: 'audius',
    label: 'Audius',
    canSearchTracks: true,
    canSearchArtists: true,
    canSearchAlbums: true,
    canSearchPlaylists: true,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: true,
    canFetchLyrics: false,
    requiresCredentials: false,
    requiresUserAuth: false,
    licenseModel: 'Open Independent Catalogue',
  },
  internet_archive: {
    id: 'internet_archive',
    label: 'Internet Archive',
    canSearchTracks: true,
    canSearchArtists: true,
    canSearchAlbums: true,
    canSearchPlaylists: false,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: false,
    canFetchLyrics: false,
    requiresCredentials: false,
    requiresUserAuth: false,
    licenseModel: 'Public Domain & Creative Commons',
  },
  jamendo: {
    id: 'jamendo',
    label: 'Jamendo',
    canSearchTracks: true,
    canSearchArtists: true,
    canSearchAlbums: true,
    canSearchPlaylists: true,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: true,
    canFetchLyrics: false,
    requiresCredentials: true,
    requiresUserAuth: false,
    licenseModel: 'Licensed Independent Music (CC)',
  },
  local: {
    id: 'local',
    label: 'Local',
    canSearchTracks: true,
    canSearchArtists: false,
    canSearchAlbums: false,
    canSearchPlaylists: false,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: false,
    canFetchLyrics: false,
    requiresCredentials: false,
    requiresUserAuth: false,
    licenseModel: 'Personal IndexedDB Audio Vault',
  },
  spotify: {
    id: 'spotify',
    label: 'Spotify',
    canSearchTracks: true,
    canSearchArtists: true,
    canSearchAlbums: true,
    canSearchPlaylists: true,
    canStreamFullLength: false,
    canPreviewOnly: true,
    canFetchPlaylists: true,
    canFetchLyrics: false,
    requiresCredentials: true,
    requiresUserAuth: true,
    licenseModel: 'OAuth 2.0 Catalogue & 30s Previews',
  },
  soundcloud: {
    id: 'soundcloud',
    label: 'SoundCloud',
    canSearchTracks: true,
    canSearchArtists: false,
    canSearchAlbums: false,
    canSearchPlaylists: false,
    canStreamFullLength: false,
    canPreviewOnly: true,
    canFetchPlaylists: false,
    canFetchLyrics: false,
    requiresCredentials: true,
    requiresUserAuth: true,
    licenseModel: 'OAuth 2.0 Authorized Discovery',
  },
  apple_music: {
    id: 'apple_music',
    label: 'Apple Music',
    canSearchTracks: true,
    canSearchArtists: false,
    canSearchAlbums: false,
    canSearchPlaylists: false,
    canStreamFullLength: true,
    canPreviewOnly: true,
    canFetchPlaylists: false,
    canFetchLyrics: false,
    requiresCredentials: true,
    requiresUserAuth: true,
    licenseModel: 'MusicKit JS & Authorized Subscriber Playback',
  },
  youtube_music: {
    id: 'youtube_music',
    label: 'YouTube Music',
    canSearchTracks: true,
    canSearchArtists: false,
    canSearchAlbums: false,
    canSearchPlaylists: false,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: false,
    canFetchLyrics: true,
    requiresCredentials: false,
    requiresUserAuth: false,
    licenseModel: 'YouTube Music catalog access; subject to YouTube terms',
  },
  jiosaavn: {
    id: 'jiosaavn',
    label: 'JioSaavn',
    canSearchTracks: true,
    canSearchArtists: true,
    canSearchAlbums: true,
    canSearchPlaylists: false,
    canStreamFullLength: true,
    canPreviewOnly: false,
    canFetchPlaylists: false,
    canFetchLyrics: false,
    requiresCredentials: true,
    requiresUserAuth: false,
    licenseModel: 'Authorized Partner Integration Only',
  },
};
