import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Heart,
  Play,
  Search as SearchIcon,
  X,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { formatCount, groupSearchTracks } from '../lib/format';
import {
  getAudiusArtistTracks,
  getAudiusPlaylistTracks,
} from '../providers/audiusAdapter';
import {
  getInternetArchiveAlbumTracks,
  searchInternetArchive,
} from '../providers/internetArchiveAdapter';
import { PROVIDER_ADAPTERS, runUnifiedSearch } from '../providers/providerRegistry';
import {
  PROVIDER_LABELS,
  type ProviderId,
  type SearchResultsBundle,
  type UnifiedAlbum,
  type UnifiedArtist,
  type UnifiedPlaylist,
  type UnifiedTrack,
} from '../types/music';

const SUGGESTIONS = [
  'Ambient',
  'Synthwave',
  'Lo-Fi',
  'Electronic',
  'Jazz',
  'Classical',
];

type ResultTab = 'all' | 'songs' | 'artists' | 'albums' | 'playlists';
type ProviderFilter = 'all' | ProviderId;

const PROVIDER_TABS: { id: ProviderFilter; label: string }[] = [
  { id: 'all', label: 'All Providers' },
  { id: 'audius', label: 'Audius' },
  { id: 'internet_archive', label: 'Internet Archive' },
  { id: 'jamendo', label: 'Jamendo' },
  { id: 'local', label: 'Local' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'apple_music', label: 'Apple Music' },
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'jiosaavn', label: 'JioSaavn' },
  { id: 'youtube_music', label: 'YouTube Music' },
];

export function SearchView() {
  const {
    localTracks,
    providers,
    searchHistory,
    addSearchQueryToHistory,
    clearSearchHistory,
    isArtistFavourited,
    toggleFavouriteArtist,
    isAlbumSaved,
    toggleSaveAlbum,
    setActiveNav,
    showToast,
  } = useAura();
  const { playTrack } = usePlayer();

  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [typeTab, setTypeTab] = useState<ResultTab>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [loading, setLoading] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<SearchResultsBundle>({
    tracks: [],
    trackGroups: [],
    artists: [],
    albums: [],
    playlists: [],
    providerErrors: {},
  });

  const [drillPlaylist, setDrillPlaylist] = useState<UnifiedPlaylist | null>(null);
  const [drillArtist, setDrillArtist] = useState<UnifiedArtist | null>(null);
  const [drillAlbum, setDrillAlbum] = useState<UnifiedAlbum | null>(null);
  const [drillTracks, setDrillTracks] = useState<UnifiedTrack[]>([]);
  const [loadingDrill, setLoadingDrill] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryText.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryText]);

  useEffect(() => {
    if (!debouncedQuery) {
      setResults({
        tracks: [],
        trackGroups: [],
        artists: [],
        albums: [],
        playlists: [],
        providerErrors: {},
      });
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setExpandedGroups({});
    addSearchQueryToHistory(debouncedQuery);

    runUnifiedSearch(debouncedQuery, {
      providerFilter,
      providers,
      localTracks,
      signal: controller.signal,
    })
      .then((bundle) => {
        if (!controller.signal.aborted) {
          setResults(bundle);
          setLoading(false);
        }
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError') return;
        setLoading(false);
      });

    return () => controller.abort();
  }, [
    debouncedQuery,
    providerFilter,
    localTracks,
    providers,
    addSearchQueryToHistory,
  ]);

  const filteredTracks = useMemo(() => {
    if (providerFilter === 'all') return results.tracks;
    return results.tracks.filter((t) => t.provider === providerFilter);
  }, [results.tracks, providerFilter]);

  const filteredGroups = useMemo(() => {
    if (providerFilter === 'all') return results.trackGroups;
    return groupSearchTracks(filteredTracks);
  }, [results.trackGroups, filteredTracks, providerFilter]);

  const primaryQueue = useMemo(
    () => filteredGroups.map((g) => g.primary),
    [filteredGroups],
  );

  const filteredArtists = useMemo(() => {
    if (providerFilter === 'all') return results.artists;
    return results.artists.filter((a) => a.provider === providerFilter);
  }, [results.artists, providerFilter]);

  const filteredAlbums = useMemo(() => {
    if (providerFilter === 'all') return results.albums;
    return results.albums.filter((a) => a.provider === providerFilter);
  }, [results.albums, providerFilter]);

  const filteredPlaylists = useMemo(() => {
    if (providerFilter === 'all') return results.playlists;
    return results.playlists.filter((p) => p.provider === providerFilter);
  }, [results.playlists, providerFilter]);

  const openArtistDetail = async (artist: UnifiedArtist) => {
    if (artist.provider === 'audius') {
      setDrillArtist(artist);
      setDrillPlaylist(null);
      setDrillAlbum(null);
      setLoadingDrill(true);
      try {
        const tracks = await getAudiusArtistTracks(artist.providerArtistId);
        setDrillTracks(tracks);
      } catch {
        showToast('Unable to load artist tracks');
        setDrillTracks([]);
      } finally {
        setLoadingDrill(false);
      }
      return;
    }

    if (artist.provider === 'internet_archive') {
      setDrillArtist(artist);
      setDrillPlaylist(null);
      setDrillAlbum(null);
      setLoadingDrill(true);
      try {
        const res = await searchInternetArchive(artist.name);
        setDrillTracks(res.tracks);
      } catch {
        showToast('Unable to load Archive artist recordings');
        setDrillTracks([]);
      } finally {
        setLoadingDrill(false);
      }
      return;
    }

    if (artist.externalUrl) {
      window.open(artist.externalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const openPlaylistDetail = async (pl: UnifiedPlaylist) => {
    if (pl.provider !== 'audius') {
      if (pl.externalUrl) window.open(pl.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setDrillPlaylist(pl);
    setDrillArtist(null);
    setDrillAlbum(null);
    setLoadingDrill(true);
    try {
      const tracks = await getAudiusPlaylistTracks(pl.providerPlaylistId);
      setDrillTracks(tracks);
    } catch {
      showToast('Unable to load playlist tracks');
      setDrillTracks([]);
    } finally {
      setLoadingDrill(false);
    }
  };

  const openAlbumDetail = async (album: UnifiedAlbum) => {
    if (album.provider === 'internet_archive') {
      setDrillAlbum(album);
      setDrillArtist(null);
      setDrillPlaylist(null);
      setLoadingDrill(true);
      try {
        const tracks = await getInternetArchiveAlbumTracks(album.providerAlbumId);
        setDrillTracks(tracks);
      } catch {
        showToast('Unable to load album tracks');
        setDrillTracks([]);
      } finally {
        setLoadingDrill(false);
      }
      return;
    }

    if (album.provider === 'audius') {
      setDrillAlbum(album);
      setDrillArtist(null);
      setDrillPlaylist(null);
      setLoadingDrill(true);
      try {
        const tracks = await getAudiusPlaylistTracks(album.providerAlbumId);
        setDrillTracks(tracks);
      } catch {
        showToast('Unable to load album tracks');
        setDrillTracks([]);
      } finally {
        setLoadingDrill(false);
      }
      return;
    }

    if (album.externalUrl) {
      window.open(album.externalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  if (drillArtist || drillPlaylist || drillAlbum) {
    const title = drillArtist
      ? drillArtist.name
      : drillAlbum
        ? drillAlbum.title
        : drillPlaylist!.title;
    const art = drillArtist
      ? drillArtist.artworkUrl
      : drillAlbum
        ? drillAlbum.artworkUrl
        : drillPlaylist!.artworkUrl;
    const providerId = drillArtist
      ? drillArtist.provider
      : drillAlbum
        ? drillAlbum.provider
        : drillPlaylist!.provider;
    const kindLabel = drillArtist ? 'Artist' : drillAlbum ? 'Album' : 'Playlist';
    const artistFollowed = drillArtist ? isArtistFavourited(drillArtist.internalId) : false;
    const albumSaved = drillAlbum ? isAlbumSaved(drillAlbum.internalId) : false;

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setDrillArtist(null);
            setDrillPlaylist(null);
            setDrillAlbum(null);
          }}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Search</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-5 pb-5 border-b border-white/[0.07]">
          <Artwork
            src={art}
            alt={title}
            sizeClass="w-32 h-32"
            roundedClass={drillArtist ? 'rounded-full' : 'rounded-xl'}
          />
          <div className="space-y-2 min-w-0">
            <p className="text-xs text-[#A1A1AA]">
              {PROVIDER_LABELS[providerId]} · {kindLabel}
            </p>
            <h1 className="font-display text-2xl font-semibold text-[#F4F4F6] truncate">
              {title}
            </h1>
            {drillAlbum && (
              <p className="text-xs text-[#A1A1AA]">
                {drillAlbum.artist}
                {drillAlbum.releaseDate ? ` · ${drillAlbum.releaseDate}` : ''}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {drillTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => playTrack(drillTracks[0], drillTracks)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play All</span>
                </button>
              )}
              {drillArtist && (
                <button
                  type="button"
                  onClick={() => toggleFavouriteArtist(drillArtist)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                    artistFollowed
                      ? 'bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]'
                      : 'border border-white/[0.15] text-[#F4F4F6] hover:bg-white/[0.06]'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" fill={artistFollowed ? 'currentColor' : 'none'} />
                  <span>{artistFollowed ? 'Following' : 'Follow Artist'}</span>
                </button>
              )}
              {drillAlbum && (
                <button
                  type="button"
                  onClick={() => toggleSaveAlbum(drillAlbum)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                    albumSaved
                      ? 'bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]'
                      : 'border border-white/[0.15] text-[#F4F4F6] hover:bg-white/[0.06]'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" fill={albumSaved ? 'currentColor' : 'none'} />
                  <span>{albumSaved ? 'Album Saved' : 'Save Album'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {loadingDrill ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : drillTracks.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center text-sm text-[#71717A]">
            No playable tracks found in this collection.
          </div>
        ) : (
          <div className="space-y-0.5">
            {drillTracks.map((t, idx) => (
              <TrackRow key={t.internalId} track={t} index={idx} queueContext={drillTracks} />
            ))}
          </div>
        )}
      </div>
    );
  }

  const errorEntries = Object.entries(results.providerErrors) as [ProviderId, string][];
  const unavailableProvider =
    providerFilter !== 'all' && !PROVIDER_ADAPTERS[providerFilter].isAvailable(providers[providerFilter])
      ? providerFilter
      : null;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
          Search
        </h1>

        <div className="relative">
          <SearchIcon className="w-4 h-4 text-[#71717A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search songs, artists, albums, or playlists across providers..."
            className="w-full bg-[#111114] border border-white/[0.1] rounded-xl pl-11 pr-10 py-3.5 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-[#38BDF8]/60"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-[#71717A] hover:text-[#F4F4F6]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Provider & Type Filter Controls */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg overflow-x-auto max-w-full self-start">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'songs', label: 'Songs' },
                { id: 'artists', label: 'Artists' },
                { id: 'albums', label: 'Albums' },
                { id: 'playlists', label: 'Playlists' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  typeTab === tab.id
                    ? 'bg-[#F4F4F6] text-[#070709]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg overflow-x-auto max-w-full">
            {PROVIDER_TABS.map((pf) => (
              <button
                key={pf.id}
                type="button"
                onClick={() => setProviderFilter(pf.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  providerFilter === pf.id
                    ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                    : 'text-[#71717A] hover:text-[#F4F4F6]'
                }`}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Independent Provider Error Notices */}
      {errorEntries.length > 0 && (
        <div className="space-y-2">
          {errorEntries.map(([prov, msg]) => (
            <div
              key={prov}
              className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-white/[0.08] bg-[#111114] text-xs text-[#A1A1AA]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                <span>
                  {PROVIDER_LABELS[prov]}: {msg}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveNav('settings')}
                className="text-[#38BDF8] hover:underline shrink-0"
              >
                Settings
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Unconfigured / Disconnected selected provider prompt */}
      {unavailableProvider && (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#F4F4F6]">
              {PROVIDER_LABELS[unavailableProvider]} is not active
            </p>
            <p className="text-xs text-[#A1A1AA] mt-1">
              {unavailableProvider === 'jamendo' || unavailableProvider === 'jiosaavn'
                ? `Configure authorized ${PROVIDER_LABELS[unavailableProvider]} server credentials in Settings to enable this catalogue.`
                : `Connect your ${PROVIDER_LABELS[unavailableProvider]} account in Settings to search and stream from this provider.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('settings')}
            className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium whitespace-nowrap self-start sm:self-auto hover:bg-white transition-colors"
          >
            Open Settings
          </button>
        </div>
      )}

      {/* Initial Suggestions & History */}
      {!debouncedQuery ? (
        <div className="space-y-8 pt-2">
          {searchHistory.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-[#A1A1AA]">Recent Searches</h2>
                <button
                  type="button"
                  onClick={clearSearchHistory}
                  className="text-xs text-[#71717A] hover:text-[#F4F4F6]"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchHistory.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setQueryText(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#111114] hover:bg-white/[0.06] text-xs text-[#F4F4F6] transition-colors"
                  >
                    <Clock className="w-3 h-3 text-[#71717A]" />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-medium text-[#A1A1AA]">Suggested Queries</h2>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQueryText(term)}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#111114] hover:border-[#38BDF8]/40 text-xs font-medium text-[#F4F4F6] transition-colors"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : filteredGroups.length === 0 &&
        filteredArtists.length === 0 &&
        filteredAlbums.length === 0 &&
        filteredPlaylists.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-[#F4F4F6]">
            No results for "{debouncedQuery}"
          </p>
          <p className="text-xs text-[#71717A]">
            Try a different spelling or switch provider filters.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {(typeTab === 'all' || typeTab === 'songs') && filteredGroups.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
                  Songs
                </h2>
                <span className="text-xs text-[#71717A] font-mono-tabular">
                  {filteredGroups.length} unique · {filteredTracks.length} total sources
                </span>
              </div>
              <div className="space-y-1">
                {filteredGroups.map((group) => {
                  const hasAlternates = group.alternates.length > 0;
                  const isExpanded = Boolean(expandedGroups[group.groupKey]);
                  return (
                    <div key={group.groupKey} className="space-y-0.5">
                      <TrackRow
                        track={group.primary}
                        queueContext={primaryQueue}
                      />
                      {hasAlternates && (
                        <div className="pl-14 pb-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedGroups((prev) => ({
                                ...prev,
                                [group.groupKey]: !prev[group.groupKey],
                              }))
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA] hover:text-[#38BDF8] transition-colors py-1"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {group.alternates.length} alternate{' '}
                              {group.alternates.length === 1 ? 'version / source' : 'versions / sources'}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="mt-1 pl-2 border-l border-white/[0.08] space-y-0.5">
                              {group.alternates.map((alt) => (
                                <TrackRow
                                  key={alt.internalId}
                                  track={alt}
                                  queueContext={[group.primary, ...group.alternates]}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(typeTab === 'all' || typeTab === 'artists') && filteredArtists.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
                Artists
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                {filteredArtists.map((artist) => {
                  const followed = isArtistFavourited(artist.internalId);
                  return (
                    <div
                      key={artist.internalId}
                      className="text-center space-y-2 p-3 rounded-xl hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openArtistDetail(artist)}
                        className="w-full space-y-2 text-center"
                      >
                        <Artwork
                          src={artist.artworkUrl}
                          alt={artist.name}
                          sizeClass="w-full aspect-square"
                          roundedClass="rounded-full"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F4F4F6] truncate">
                            {artist.name}
                          </p>
                          <p className="text-xs text-[#71717A] truncate">
                            {PROVIDER_LABELS[artist.provider]}
                            {artist.followerCount ? ` · ${formatCount(artist.followerCount)}` : ''}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavouriteArtist(artist)}
                        className={`w-full py-1 rounded-md text-[11px] font-medium transition-colors ${
                          followed
                            ? 'text-[#38BDF8] bg-[#38BDF8]/10'
                            : 'text-[#A1A1AA] border border-white/[0.08] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {followed ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(typeTab === 'all' || typeTab === 'albums') && filteredAlbums.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
                Albums
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                {filteredAlbums.map((album) => {
                  const saved = isAlbumSaved(album.internalId);
                  return (
                    <div
                      key={album.internalId}
                      className="group text-left space-y-2 p-2 rounded-xl hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openAlbumDetail(album)}
                        className="w-full text-left space-y-2"
                      >
                        <Artwork
                          src={album.artworkUrl}
                          alt={album.title}
                          sizeClass="w-full aspect-square"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F4F4F6] truncate flex items-center gap-1">
                            <span className="truncate">{album.title}</span>
                            {album.provider !== 'audius' &&
                              album.provider !== 'internet_archive' && (
                                <ExternalLink className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100" />
                              )}
                          </p>
                          <p className="text-xs text-[#A1A1AA] truncate">
                            {album.artist} · {PROVIDER_LABELS[album.provider]}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSaveAlbum(album)}
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded transition-colors ${
                          saved
                            ? 'text-[#38BDF8] bg-[#38BDF8]/10'
                            : 'text-[#71717A] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Bookmark className="w-3 h-3" fill={saved ? 'currentColor' : 'none'} />
                        <span>{saved ? 'Saved' : 'Save Album'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(typeTab === 'all' || typeTab === 'playlists') && filteredPlaylists.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
                Playlists
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                {filteredPlaylists.map((pl) => (
                  <button
                    key={pl.internalId}
                    type="button"
                    onClick={() => openPlaylistDetail(pl)}
                    className="text-left space-y-2 p-2 rounded-xl hover:bg-white/[0.04] transition-colors"
                  >
                    <Artwork
                      src={pl.artworkUrl}
                      alt={pl.title}
                      sizeClass="w-full aspect-square"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F4F6] truncate">
                        {pl.title}
                      </p>
                      <p className="text-xs text-[#A1A1AA] truncate">
                        {pl.creator} · {PROVIDER_LABELS[pl.provider]} · {pl.trackCount} tracks
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
