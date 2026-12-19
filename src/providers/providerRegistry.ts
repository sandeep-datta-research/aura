import { deduplicateTracks, groupSearchTracks } from '../lib/format';
import { getCachedResult, setCachedResult } from '../lib/providerCache';
import type {
  ProviderId,
  ProviderStatusMap,
  SearchResultsBundle,
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedPlaylist,
  UnifiedTrack,
} from '../types/music';
import {
  getAudiusArtistTracks,
  getAudiusPlaylistTracks,
  getAudiusTrendingTracks,
  searchAudiusAll,
} from './audiusAdapter';
import {
  searchAppleMusic,
  searchLocalTracks,
  searchSoundCloud,
  searchSpotify,
  searchYouTubeMusic,
} from './externalAdapters';
import { internetArchiveAdapter } from './internetArchiveAdapter';
import { jamendoAdapter } from './jamendoAdapter';
import { jiosaavnAdapter } from './jiosaavnAdapter';
import { PROVIDER_CAPABILITIES, type MusicProviderAdapter } from './providerInterface';

export const PROVIDER_ADAPTERS: Record<ProviderId, MusicProviderAdapter> = {
  audius: {
    id: 'audius',
    capabilities: PROVIDER_CAPABILITIES.audius,
    isAvailable: () => true,
    search: searchAudiusAll,
    getTrending: getAudiusTrendingTracks,
    getArtistTracks: getAudiusArtistTracks,
    getPlaylistTracks: getAudiusPlaylistTracks,
    resolvePlayableSource: async (track) => track.streamUrl || null,
  },
  internet_archive: internetArchiveAdapter,
  jamendo: jamendoAdapter,
  local: {
    id: 'local',
    capabilities: PROVIDER_CAPABILITIES.local,
    isAvailable: () => true,
    search: async () => ({ tracks: [], artists: [], albums: [], playlists: [] }),
  },
  spotify: {
    id: 'spotify',
    capabilities: PROVIDER_CAPABILITIES.spotify,
    isAvailable: (status) => status.connected,
    search: searchSpotify,
    resolvePlayableSource: async (track) => track.streamUrl || null,
  },
  soundcloud: {
    id: 'soundcloud',
    capabilities: PROVIDER_CAPABILITIES.soundcloud,
    isAvailable: (status) => status.connected,
    search: searchSoundCloud,
    resolvePlayableSource: async (track) => track.streamUrl || null,
  },
  apple_music: {
    id: 'apple_music',
    capabilities: PROVIDER_CAPABILITIES.apple_music,
    isAvailable: (status) => status.configured,
    search: (q) => searchAppleMusic(q),
    resolvePlayableSource: async (track) => track.streamUrl || null,
  },
  jiosaavn: jiosaavnAdapter,
  youtube_music: {
    id: 'youtube_music',
    capabilities: PROVIDER_CAPABILITIES.youtube_music,
    isAvailable: (status) => status.connected,
    search: searchYouTubeMusic,
    resolvePlayableSource: async (track) => track.streamUrl || null,
  },
};

export async function runUnifiedSearch(
  query: string,
  options: {
    providerFilter: 'all' | ProviderId;
    providers: ProviderStatusMap;
    localTracks: UnifiedTrack[];
    signal?: AbortSignal;
  },
): Promise<SearchResultsBundle> {
  const clean = query.trim();
  if (!clean) {
    return {
      tracks: [],
      trackGroups: [],
      artists: [],
      albums: [],
      playlists: [],
      providerErrors: {},
    };
  }

  const { providerFilter, providers, localTracks, signal } = options;

  const errors: Partial<Record<ProviderId, string>> = {};
  const allTracks: UnifiedTrack[] = [];
  const allArtists: UnifiedArtist[] = [];
  const allAlbums: UnifiedAlbum[] = [];
  const allPlaylists: UnifiedPlaylist[] = [];

  if (providerFilter === 'all' || providerFilter === 'local') {
    const localRes = searchLocalTracks(clean, localTracks);
    allTracks.push(...localRes.tracks);
  }

  const remoteProviders: ProviderId[] = [
    'audius',
    'internet_archive',
    'jamendo',
    'spotify',
    'apple_music',
    'soundcloud',
    'jiosaavn',
    'youtube_music',
  ];

  const tasks = remoteProviders
    .filter((pid) => {
      if (providerFilter !== 'all' && providerFilter !== pid) return false;
      const adapter = PROVIDER_ADAPTERS[pid];
      return adapter.isAvailable(providers[pid]);
    })
    .map(async (pid) => {
      const cacheKey = `unified:${pid}:${clean.toLowerCase()}`;
      const cached = getCachedResult<{
        tracks: UnifiedTrack[];
        artists: UnifiedArtist[];
        albums: UnifiedAlbum[];
        playlists: UnifiedPlaylist[];
      }>(cacheKey);

      if (cached) {
        allTracks.push(...cached.tracks);
        allArtists.push(...cached.artists);
        allAlbums.push(...cached.albums);
        allPlaylists.push(...cached.playlists);
        return;
      }

      try {
        const res = await PROVIDER_ADAPTERS[pid].search(clean, signal);
        setCachedResult(cacheKey, res);
        allTracks.push(...res.tracks);
        allArtists.push(...res.artists);
        allAlbums.push(...res.albums);
        allPlaylists.push(...res.playlists);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        errors[pid] = err instanceof Error ? err.message : `${PROVIDER_CAPABILITIES[pid].label} search failed`;
      }
    });

  await Promise.allSettled(tasks);

  const trackGroups = groupSearchTracks(allTracks);
  const tracks = deduplicateTracks(allTracks);

  return {
    tracks,
    trackGroups,
    artists: allArtists,
    albums: allAlbums,
    playlists: allPlaylists,
    providerErrors: errors,
  };
}
