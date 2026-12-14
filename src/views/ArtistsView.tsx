import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Heart,
  Play,
  Search as SearchIcon,
  UserPlus,
  Users,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { deduplicateTracks, formatCount } from '../lib/format';
import {
  deriveArtistsFromTracks,
  getAudiusArtistTracks,
  getAudiusTrendingTracks,
} from '../providers/audiusAdapter';
import {
  getInternetArchiveFeatured,
  searchInternetArchive,
} from '../providers/internetArchiveAdapter';
import {
  PROVIDER_LABELS,
  type UnifiedArtist,
  type UnifiedTrack,
} from '../types/music';

export function ArtistsView() {
  const {
    favouriteArtists,
    isArtistFavourited,
    toggleFavouriteArtist,
    library,
    localTracks,
    history,
    showToast,
  } = useAura();
  const { playTrack } = usePlayer();

  const [filterText, setFilterText] = useState('');
  const [discoveredTracks, setDiscoveredTracks] = useState<UnifiedTrack[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);

  const [selectedArtist, setSelectedArtist] = useState<UnifiedArtist | null>(null);
  const [artistTracks, setArtistTracks] = useState<UnifiedTrack[]>([]);
  const [loadingArtist, setLoadingArtist] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingFeed(true);

    Promise.allSettled([
      getAudiusTrendingTracks({ time: 'week', limit: 18 }, controller.signal),
      getInternetArchiveFeatured({ limit: 10 }, controller.signal),
    ])
      .then(([audiusRes, archiveRes]) => {
        const combined: UnifiedTrack[] = [];
        if (audiusRes.status === 'fulfilled') combined.push(...audiusRes.value);
        if (archiveRes.status === 'fulfilled') combined.push(...archiveRes.value);
        setDiscoveredTracks(combined);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingFeed(false);
      });

    return () => controller.abort();
  }, []);

  const followedArtists = useMemo(
    () => favouriteArtists.map((entry) => entry.artist),
    [favouriteArtists],
  );

  const discoveredArtists = useMemo(() => {
    const followedKeys = new Set(
      followedArtists.map((a) => `${a.provider}:${a.name.toLowerCase()}`),
    );
    const audiusArtists = deriveArtistsFromTracks(
      discoveredTracks.filter((t) => t.provider === 'audius'),
    );

    const extraArtistsMap = new Map<string, UnifiedArtist>();
    const allPersonalAndArchive = [
      ...discoveredTracks.filter((t) => t.provider !== 'audius'),
      ...history.map((h) => h.track),
      ...library.map((l) => l.track),
      ...localTracks,
    ];

    for (const t of allPersonalAndArchive) {
      const artistName = t.artist.trim();
      if (!artistName) continue;
      const dedupKey = `${t.provider}:${artistName.toLowerCase()}`;
      if (followedKeys.has(dedupKey) || extraArtistsMap.has(dedupKey)) continue;
      extraArtistsMap.set(dedupKey, {
        internalId: `${t.provider}_artist:${t.artistId || encodeURIComponent(artistName.toLowerCase())}`,
        provider: t.provider,
        providerArtistId: t.artistId || encodeURIComponent(artistName.toLowerCase()),
        name: artistName,
        artworkUrl: t.artworkUrl,
        externalUrl: t.externalUrl,
      });
    }

    const filteredAudius = audiusArtists.filter(
      (a) => !followedKeys.has(`${a.provider}:${a.name.toLowerCase()}`),
    );

    return [...filteredAudius, ...Array.from(extraArtistsMap.values())];
  }, [discoveredTracks, followedArtists, history, library, localTracks]);

  const query = filterText.trim().toLowerCase();

  const visibleFollowed = useMemo(
    () =>
      query
        ? followedArtists.filter((a) => a.name.toLowerCase().includes(query))
        : followedArtists,
    [followedArtists, query],
  );

  const visibleDiscovered = useMemo(
    () =>
      (query
        ? discoveredArtists.filter((a) => a.name.toLowerCase().includes(query))
        : discoveredArtists
      ).slice(0, 24),
    [discoveredArtists, query],
  );

  const openArtist = async (artist: UnifiedArtist) => {
    setSelectedArtist(artist);
    setLoadingArtist(true);
    const localKnown = deduplicateTracks(
      [
        ...discoveredTracks,
        ...history.map((h) => h.track),
        ...library.map((l) => l.track),
        ...localTracks,
      ].filter((t) => t.artist.toLowerCase() === artist.name.toLowerCase()),
    );

    try {
      if (artist.provider === 'audius' && artist.providerArtistId) {
        const fetched = await getAudiusArtistTracks(artist.providerArtistId);
        setArtistTracks(fetched.length > 0 ? fetched : localKnown);
      } else if (artist.provider === 'internet_archive') {
        const res = await searchInternetArchive(artist.name);
        const matched = res.tracks.filter(
          (t) =>
            t.artist.toLowerCase().includes(artist.name.toLowerCase()) ||
            artist.name.toLowerCase().includes(t.artist.toLowerCase()),
        );
        setArtistTracks(deduplicateTracks([...matched, ...localKnown]));
      } else {
        setArtistTracks(localKnown);
      }
    } catch {
      if (localKnown.length > 0) {
        setArtistTracks(localKnown);
      } else {
        showToast('Unable to load tracks for this artist right now');
        setArtistTracks([]);
      }
    } finally {
      setLoadingArtist(false);
    }
  };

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
          <span>Back to Artists</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6 pb-6 border-b border-white/[0.07]">
          <Artwork
            src={selectedArtist.artworkUrl}
            alt={selectedArtist.name}
            sizeClass="w-32 h-32 sm:w-40 sm:h-40"
            roundedClass="rounded-full"
          />
          <div className="space-y-2 min-w-0 flex-1">
            <p className="text-xs text-[#A1A1AA]">
              {PROVIDER_LABELS[selectedArtist.provider]} · Artist
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6] truncate">
              {selectedArtist.name}
            </h1>
            {selectedArtist.followerCount !== undefined && (
              <p className="text-xs font-mono-tabular text-[#A1A1AA]">
                {formatCount(selectedArtist.followerCount)} followers
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {artistTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => playTrack(artistTracks[0], artistTracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play All</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleFavouriteArtist(selectedArtist)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                  followed
                    ? 'bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]'
                    : 'border border-white/[0.15] text-[#F4F4F6] hover:bg-white/[0.06]'
                }`}
              >
                <Heart className="w-3.5 h-3.5" fill={followed ? 'currentColor' : 'none'} />
                <span>{followed ? 'Following' : 'Follow Artist'}</span>
              </button>
              {selectedArtist.externalUrl && (
                <a
                  href={selectedArtist.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-white/[0.1] text-xs text-[#A1A1AA] hover:text-[#F4F4F6]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Source</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {loadingArtist ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : artistTracks.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center text-sm text-[#71717A]">
            No public tracks resolved for this artist yet.
          </div>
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

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Artists
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 font-mono-tabular">
            {followedArtists.length} followed · {discoveredArtists.length} discovered across providers
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <SearchIcon className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter artists..."
            className="w-full bg-[#111114] border border-white/[0.08] rounded-lg pl-10 pr-4 py-2 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-[#38BDF8]/50"
          />
        </div>
      </div>

      {/* Followed Artists */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F4F4F6] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#38BDF8]" strokeWidth={1.75} />
            <span>Followed Artists</span>
          </h2>
        </div>

        {visibleFollowed.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-6 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-white/[0.05] flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4 text-[#A1A1AA]" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">
                {followedArtists.length === 0
                  ? 'No followed artists yet'
                  : 'No followed artists match your filter'}
              </p>
              <p className="text-xs text-[#71717A] mt-0.5">
                Open any artist below or in Search and tap Follow to keep them in your directory.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {visibleFollowed.map((artist) => (
              <div
                key={artist.internalId}
                className="group relative text-center space-y-2.5 p-3 rounded-xl border border-white/[0.06] bg-[#111114]/60 hover:bg-white/[0.05] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => openArtist(artist)}
                  className="w-full space-y-2.5 text-center"
                >
                  <Artwork
                    src={artist.artworkUrl}
                    alt={artist.name}
                    sizeClass="w-full aspect-square"
                    roundedClass="rounded-full"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F4F4F6] truncate">{artist.name}</p>
                    <p className="text-xs text-[#71717A] truncate">
                      {PROVIDER_LABELS[artist.provider]}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => toggleFavouriteArtist(artist)}
                  aria-label={`Unfollow ${artist.name}`}
                  className="w-full py-1 rounded-md text-[11px] font-medium text-[#38BDF8] bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 transition-colors"
                >
                  Following
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Discovered Artists */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
            Discovered Across Ecosystem
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Live independent creators from Audius, Internet Archive, and your listening history.
          </p>
        </div>

        {loadingFeed && visibleDiscovered.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-square rounded-full bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : visibleDiscovered.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center text-sm text-[#71717A]">
            No discovered artists match your filter.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {visibleDiscovered.map((artist) => {
              const followed = isArtistFavourited(artist.internalId);
              return (
                <div
                  key={artist.internalId}
                  className="group text-center space-y-2.5 p-3 rounded-xl hover:bg-white/[0.04] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openArtist(artist)}
                    className="w-full space-y-2.5 text-center"
                  >
                    <Artwork
                      src={artist.artworkUrl}
                      alt={artist.name}
                      sizeClass="w-full aspect-square"
                      roundedClass="rounded-full"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F4F6] truncate">{artist.name}</p>
                      <p className="text-xs text-[#71717A] truncate">
                        {PROVIDER_LABELS[artist.provider]}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavouriteArtist(artist)}
                    className={`w-full py-1 rounded-md text-[11px] font-medium transition-colors ${
                      followed
                        ? 'text-[#38BDF8] bg-[#38BDF8]/10'
                        : 'text-[#A1A1AA] border border-white/[0.08] hover:text-[#F4F4F6] hover:border-white/20'
                    }`}
                  >
                    {followed ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
