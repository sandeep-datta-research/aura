export type ProviderId =
  | 'audius'
  | 'internet_archive'
  | 'jamendo'
  | 'local'
  | 'spotify'
  | 'soundcloud'
  | 'apple_music'
  | 'jiosaavn'
  | 'youtube_music';

export type PlayabilityStatus =
  | 'playable'
  | 'preview_only'
  | 'requires_auth'
  | 'requires_premium'
  | 'unavailable';

export type NavSection =
  | 'home'
  | 'explore'
  | 'search'
  | 'library'
  | 'playlists'
  | 'artists'
  | 'favourites'
  | 'recent'
  | 'settings';

export type RepeatMode = 'off' | 'all' | 'one';

export interface ProviderCapabilities {
  id: ProviderId;
  label: string;
  canSearchTracks: boolean;
  canSearchArtists: boolean;
  canSearchAlbums: boolean;
  canSearchPlaylists: boolean;
  canStreamFullLength: boolean;
  canPreviewOnly: boolean;
  canFetchPlaylists: boolean;
  canFetchLyrics: boolean;
  requiresCredentials: boolean;
  requiresUserAuth: boolean;
  licenseModel: string;
}

export interface UnifiedTrack {
  internalId: string;
  provider: ProviderId;
  providerTrackId: string;
  title: string;
  artist: string;
  album?: string;
  albumId?: string;
  artworkUrl?: string;
  durationSeconds: number;
  playabilityStatus: PlayabilityStatus;
  streamUrl?: string;
  externalUrl?: string;
  genre?: string;
  releaseDate?: string;
  playCount?: number;
  artistId?: string;
  licenseUrl?: string;
  versionLabel?: string;
}

export interface UnifiedArtist {
  internalId: string;
  provider: ProviderId;
  providerArtistId: string;
  name: string;
  handle?: string;
  artworkUrl?: string;
  followerCount?: number;
  externalUrl?: string;
}

export interface UnifiedAlbum {
  internalId: string;
  provider: ProviderId;
  providerAlbumId: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  trackCount?: number;
  releaseDate?: string;
  externalUrl?: string;
}

export interface UnifiedPlaylist {
  internalId: string;
  provider: ProviderId;
  providerPlaylistId: string;
  title: string;
  creator: string;
  description?: string;
  artworkUrl?: string;
  trackCount: number;
  externalUrl?: string;
  tracks?: UnifiedTrack[];
}

export interface TrackGroup {
  groupKey: string;
  primary: UnifiedTrack;
  alternates: UnifiedTrack[];
}

export interface SearchResultsBundle {
  tracks: UnifiedTrack[];
  trackGroups: TrackGroup[];
  artists: UnifiedArtist[];
  albums: UnifiedAlbum[];
  playlists: UnifiedPlaylist[];
  providerErrors: Partial<Record<ProviderId, string>>;
}

export interface LibraryEntry {
  id: string;
  trackKey: string;
  track: UnifiedTrack;
  isFavourite: boolean;
  isSaved: boolean;
  savedAt: string;
  updatedAt: string;
}

export interface FavouriteArtistEntry {
  id: string;
  artistKey: string;
  artist: UnifiedArtist;
  followedAt: string;
}

export interface SavedAlbumEntry {
  id: string;
  albumKey: string;
  album: UnifiedAlbum;
  savedAt: string;
}

export interface UserPlaylist {
  id: string;
  title: string;
  description: string;
  artworkUrl?: string;
  trackCount: number;
  items: UserPlaylistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface UserPlaylistItem {
  id: string;
  playlistId: string;
  position: number;
  track: UnifiedTrack;
  addedAt: string;
}

export interface ListeningHistoryEntry {
  id: string;
  track: UnifiedTrack;
  playedAt: string;
}

export interface UserPreferences {
  density: 'comfortable' | 'compact';
  reducedMotion: boolean;
  autoplay: boolean;
  defaultShuffle: boolean;
  defaultRepeat: RepeatMode;
  normalizeVolume: boolean;
  eqEnabled: boolean;
  eqPreset: string;
  eqBands: [number, number, number, number, number];
}

export interface ProviderStatusInfo {
  connected: boolean;
  configured: boolean;
  displayHandle?: string;
  product?: string;
}

export type ProviderStatusMap = Record<ProviderId, ProviderStatusInfo>;

export interface LyricsLine {
  timeSeconds: number;
  text: string;
}

export interface LyricsResult {
  id?: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  lines: LyricsLine[];
  source: 'lrclib' | 'youtube_music';
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  audius: 'Audius',
  internet_archive: 'Internet Archive',
  jamendo: 'Jamendo',
  local: 'Local',
  spotify: 'Spotify',
  soundcloud: 'SoundCloud',
  apple_music: 'Apple Music',
  jiosaavn: 'JioSaavn',
  youtube_music: 'YouTube Music',
};

export const PLAYABILITY_LABELS: Record<PlayabilityStatus, string> = {
  playable: 'Streamable',
  preview_only: '30s Preview',
  requires_auth: 'Sign In Required',
  requires_premium: 'Premium Required',
  unavailable: 'Unavailable',
};
