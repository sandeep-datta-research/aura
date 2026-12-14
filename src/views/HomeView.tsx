import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  Heart,
  Pause,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import {
  formatCount,
  getGreeting,
  HERO_STUDIO_ARTWORK,
} from '../lib/format';
import {
  deriveArtistsFromTracks,
  getAudiusArtistTracks,
  getAudiusPlaylistTracks,
  getAudiusTrendingPlaylists,
  getAudiusTrendingTracks,
  getAudiusUndergroundTracks,
} from '../providers/audiusAdapter';
import { getInternetArchiveFeatured } from '../providers/internetArchiveAdapter';
import {
  PROVIDER_LABELS,
  type UnifiedArtist,
  type UnifiedPlaylist,
  type UnifiedTrack,
} from '../types/music';

export function HomeView() {
  const {
    displayName,
    history,
    localTracks,
    isArtistFavourited,
    toggleFavouriteArtist,
    setActiveNav,
    importLocalFiles,
    showToast,
  } = useAura();
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();

  const [trending, setTrending] = useState<UnifiedTrack[]>([]);
  const [underground, setUnderground] = useState<UnifiedTrack[]>([]);
  const [archiveFeatured, setArchiveFeatured] = useState<UnifiedTrack[]>([]);
  const [featuredPlaylists, setFeaturedPlaylists] = useState<UnifiedPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPlaylist, setSelectedPlaylist] = useState<UnifiedPlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<UnifiedTrack[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [selectedArtist, setSelectedArtist] = useState<UnifiedArtist | null>(null);
  const [artistTracks, setArtistTracks] = useState<UnifiedTrack[]>([]);

  const loadHomeFeed = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [trendRes, underRes, plRes, archiveRes] = await Promise.allSettled([
        getAudiusTrendingTracks({ time: 'week', limit: 16 }, signal),
        getAudiusUndergroundTracks(8, signal),
        getAudiusTrendingPlaylists(6, signal),
        getInternetArchiveFeatured({ limit: 8 }, signal),
      ]);

      if (trendRes.status === 'fulfilled') {
        setTrending(trendRes.value);
      } else if (archiveRes.status === 'fulfilled' && archiveRes.value.length > 0) {
        setTrending([]);
      } else {
        throw trendRes.reason;
      }

      if (underRes.status === 'fulfilled') setUnderground(underRes.value);
      if (plRes.status === 'fulfilled') setFeaturedPlaylists(plRes.value);
      if (archiveRes.status === 'fulfilled') setArchiveFeatured(archiveRes.value);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to reach streaming providers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadHomeFeed(controller.signal);
    return () => controller.abort();
  }, []);

  const popularArtists = useMemo(() => deriveArtistsFromTracks(trending).slice(0, 6), [trending]);

  const recommended = useMemo(() => {
    const recentArtistNames = new Set(history.map((h) => h.track.artist.toLowerCase()));
    const matched = [...underground, ...trending].filter((t) =>
      recentArtistNames.has(t.artist.toLowerCase()),
    );
    const base = matched.length >= 4 ? matched : underground.slice(0, 6);
    return base.slice(0, 6);
  }, [history, trending, underground]);

  const openPlaylist = async (pl: UnifiedPlaylist) => {
    setSelectedPlaylist(pl);
    setSelectedArtist(null);
    if (pl.tracks && pl.tracks.length > 0) {
      setPlaylistTracks(pl.tracks);
      return;
    }
    setLoadingDetail(true);
    try {
      const tracks = await getAudiusPlaylistTracks(pl.providerPlaylistId);
      setPlaylistTracks(tracks);
    } catch {
      showToast('Unable to load playlist tracks');
      setPlaylistTracks([]);
    } finally {
      setLoadingDetail(false);
    }
  };

  const openArtist = async (artist: UnifiedArtist) => {
    setSelectedArtist(artist);
    setSelectedPlaylist(null);
    setLoadingDetail(true);
    try {
      const tracks = await getAudiusArtistTracks(artist.providerArtistId);
      setArtistTracks(
        tracks.length > 0
          ? tracks
          : trending.filter((t) => t.artist.toLowerCase() === artist.name.toLowerCase()),
      );
    } catch {
      setArtistTracks(trending.filter((t) => t.artist.toLowerCase() === artist.name.toLowerCase()));
    } finally {
      setLoadingDetail(false);
    }
  };

  if (selectedPlaylist) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedPlaylist(null)}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6 pb-6 border-b border-white/[0.07]">
          <Artwork
            src={selectedPlaylist.artworkUrl}
            alt={selectedPlaylist.title}
            sizeClass="w-36 h-36 sm:w-44 sm:h-44"
            roundedClass="rounded-xl"
          />
          <div className="space-y-2 min-w-0">
            <p className="text-xs text-[#A1A1AA]">
              {PROVIDER_LABELS[selectedPlaylist.provider]} · Featured Playlist
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6] text-balance">
              {selectedPlaylist.title}
            </h1>
            <p className="text-sm text-[#A1A1AA]">
              Curated by {selectedPlaylist.creator} · {playlistTracks.length || selectedPlaylist.trackCount} tracks
            </p>
            {playlistTracks.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => playTrack(playlistTracks[0], playlistTracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-sm font-medium hover:bg-white transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>Play All</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {loadingDetail ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : playlistTracks.length === 0 ? (
          <p className="text-sm text-[#71717A] py-8">No playable tracks in this collection.</p>
        ) : (
          <div className="space-y-0.5">
            {playlistTracks.map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={playlistTracks}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (selectedArtist) {
    const followed = isArtistFavourited(selectedArtist.internalId);
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedArtist(null)}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6 pb-6 border-b border-white/[0.07]">
          <Artwork
            src={selectedArtist.artworkUrl}
            alt={selectedArtist.name}
            sizeClass="w-32 h-32 sm:w-40 sm:h-40"
            roundedClass="rounded-full"
          />
          <div className="space-y-2 min-w-0">
            <p className="text-xs text-[#A1A1AA]">
              {PROVIDER_LABELS[selectedArtist.provider]} · Artist
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
              {selectedArtist.name}
            </h1>
            {selectedArtist.followerCount !== undefined && (
              <p className="text-xs font-mono-tabular text-[#A1A1AA]">
                {formatCount(selectedArtist.followerCount)} followers
              </p>
            )}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {artistTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => playTrack(artistTracks[0], artistTracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-sm font-medium hover:bg-white transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>Play Artist</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleFavouriteArtist(selectedArtist)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  followed
                    ? 'bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]'
                    : 'border border-white/[0.15] text-[#F4F4F6] hover:bg-white/[0.06]'
                }`}
              >
                <Heart className="w-4 h-4" fill={followed ? 'currentColor' : 'none'} />
                <span>{followed ? 'Following' : 'Follow'}</span>
              </button>
            </div>
          </div>
        </div>

        {loadingDetail ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : artistTracks.length === 0 ? (
          <p className="text-sm text-[#71717A] py-8">No public tracks available for this artist.</p>
        ) : (
          <div className="space-y-0.5">
            {artistTracks.map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={artistTracks}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const heroTrack = trending[0] || archiveFeatured[0];
  const heroQueue = trending.length > 0 ? trending : archiveFeatured;

  return (
    <div className="space-y-10">
      {/* Greeting & Studio Focal Hero */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#111114] min-h-[240px] flex items-end">
        <img
          src={HERO_STUDIO_ARTWORK}
          alt="AURA listening studio"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/70 to-[#070709]/20" />
        <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs text-[#38BDF8] tracking-wide">
              Your music. Your universe.
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-semibold text-[#F4F4F6] text-balance tracking-tight">
              {getGreeting()}, {displayName}
            </h1>
            <p className="text-sm text-[#A1A1AA]">
              Stream independent releases from Audius and Internet Archive, play your local vault, or unify connected platforms in one quiet workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {heroTrack && (
              <button
                type="button"
                onClick={() => {
                  if (currentTrack?.internalId === heroTrack.internalId) {
                    togglePlay();
                  } else {
                    playTrack(heroTrack, heroQueue);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-sm font-medium hover:bg-white transition-colors whitespace-nowrap"
              >
                {currentTrack?.internalId === heroTrack.internalId && isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>Play Trending</span>
              </button>
            )}
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/[0.15] bg-[#0B0B0E]/80 text-sm font-medium text-[#F4F4F6] hover:bg-white/[0.08] cursor-pointer transition-colors whitespace-nowrap">
              <Upload className="w-4 h-4" />
              <span>Import Audio</span>
              <input
                type="file"
                multiple
                accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    importLocalFiles(e.target.files).catch((err) =>
                      showToast(err instanceof Error ? err.message : 'Import failed'),
                    );
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>
        </div>
      </section>

      {/* Recently Played */}
      {history.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
              Recently Played
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('recent')}
              className="text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
            >
              View all
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {history.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  playTrack(
                    item.track,
                    history.map((h) => h.track),
                  )
                }
                className="group text-left space-y-2.5 rounded-xl p-2 hover:bg-white/[0.04] transition-colors"
              >
                <div className="relative">
                  <Artwork
                    src={item.track.artworkUrl}
                    alt={item.track.title}
                    sizeClass="w-full aspect-square"
                    roundedClass="rounded-lg"
                    isLocalFallback={item.track.provider === 'local'}
                  />
                  <span className="absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[#F4F4F6] text-[#070709] flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150">
                    <Play className="w-4 h-4 ml-0.5" />
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F4F4F6] truncate">
                    {item.track.title}
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate">
                    {item.track.artist} · {PROVIDER_LABELS[item.track.provider]}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Trending Tracks */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
              Trending on Audius
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              Live catalogue stream · Updated weekly
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadHomeFeed()}
            className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-5 flex items-center justify-between gap-4">
            <p className="text-sm text-[#A1A1AA]">{error}</p>
            <button
              type="button"
              onClick={() => loadHomeFeed()}
              className="px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#F4F4F6]"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5">
            {trending.slice(0, 10).map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={trending}
              />
            ))}
          </div>
        )}
      </section>

      {/* Internet Archive Public-Domain Picks */}
      {archiveFeatured.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
                Internet Archive Public-Domain Picks
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Open-license recordings and netlabel releases · Full-length streaming
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('explore')}
              className="text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
            >
              Explore Archive
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5">
            {archiveFeatured.slice(0, 8).map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={archiveFeatured}
              />
            ))}
          </div>
        </section>
      )}

      {/* Popular Artists */}
      {popularArtists.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
              Popular Artists
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('artists')}
              className="text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
            >
              Artist Directory
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {popularArtists.map((artist) => (
              <button
                key={artist.internalId}
                type="button"
                onClick={() => openArtist(artist)}
                className="group text-center space-y-2.5 p-3 rounded-xl hover:bg-white/[0.04] transition-colors"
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
                  <p className="text-xs text-[#71717A] truncate">Audius</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Featured Playlists */}
      {featuredPlaylists.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
            Featured Playlists
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {featuredPlaylists.map((pl) => (
              <button
                key={pl.internalId}
                type="button"
                onClick={() => openPlaylist(pl)}
                className="group text-left space-y-2.5 p-2 rounded-xl hover:bg-white/[0.04] transition-colors"
              >
                <Artwork
                  src={pl.artworkUrl}
                  alt={pl.title}
                  sizeClass="w-full aspect-square"
                  roundedClass="rounded-lg"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F4F4F6] truncate">
                    {pl.title}
                  </p>
                  <p className="text-xs text-[#A1A1AA] truncate">
                    {pl.creator} · {pl.trackCount} tracks
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* New Underground & Recommended */}
      {recommended.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
                Recommended & Underground Picks
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Emerging independent releases selected from Audius discovery
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('explore')}
              className="text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
            >
              Explore genres
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5">
            {recommended.map((track) => (
              <TrackRow
                key={track.internalId}
                track={track}
                queueContext={recommended}
              />
            ))}
          </div>
        </section>
      )}

      {/* Provider Collections Strip */}
      <section className="space-y-4 pb-4">
        <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
          Provider Collections
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setActiveNav('library')}
            className="flex items-center justify-between p-5 rounded-xl border border-white/[0.08] bg-[#111114] hover:bg-[#16161B] text-left transition-colors"
          >
            <div className="space-y-1">
              <p className="text-xs text-[#71717A]">Local Device Storage</p>
              <p className="font-display text-base font-semibold text-[#F4F4F6]">
                Your Local Audio Vault
              </p>
              <p className="text-xs text-[#A1A1AA] font-mono-tabular">
                {localTracks.length} imported file{localTracks.length === 1 ? '' : 's'} · Offline ready
              </p>
            </div>
            <Disc3 className="w-7 h-7 text-[#71717A] shrink-0" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('settings')}
            className="flex items-center justify-between p-5 rounded-xl border border-white/[0.08] bg-[#111114] hover:bg-[#16161B] text-left transition-colors"
          >
            <div className="space-y-1">
              <p className="text-xs text-[#71717A]">Connected Services</p>
              <p className="font-display text-base font-semibold text-[#F4F4F6]">
                Jamendo, Spotify, Apple Music & SoundCloud
              </p>
              <p className="text-xs text-[#A1A1AA]">
                View capabilities and authorize providers in Settings
              </p>
            </div>
            <span className="text-xs font-medium text-[#F4F4F6] border border-white/15 px-3 py-1.5 rounded-lg shrink-0">
              Configure
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
