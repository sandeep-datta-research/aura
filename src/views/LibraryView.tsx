import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Disc3,
  HardDrive,
  Heart,
  Play,
  Search as SearchIcon,
  Upload,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { deduplicateTracks, formatBytes } from '../lib/format';
import { getAudiusPlaylistTracks } from '../providers/audiusAdapter';
import { getInternetArchiveAlbumTracks } from '../providers/internetArchiveAdapter';
import {
  PROVIDER_LABELS,
  type ProviderId,
  type UnifiedAlbum,
  type UnifiedTrack,
} from '../types/music';

type LibraryTab = 'tracks' | 'recent' | 'albums' | 'artists';

const PROVIDER_FILTER_TABS: { id: 'all' | ProviderId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'local', label: 'Local' },
  { id: 'audius', label: 'Audius' },
  { id: 'internet_archive', label: 'Archive' },
  { id: 'jamendo', label: 'Jamendo' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'apple_music', label: 'Apple Music' },
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'jiosaavn', label: 'JioSaavn' },
];

export function LibraryView() {
  const {
    library,
    localTracks,
    localStorageBytes,
    savedAlbums,
    favouriteArtists,
    toggleSaveAlbum,
    isAlbumSaved,
    toggleFavouriteArtist,
    importLocalFiles,
    removeLocalTrack,
    setActiveNav,
    showToast,
  } = useAura();
  const { playTrack } = usePlayer();

  const [tab, setTab] = useState<LibraryTab>('tracks');
  const [filterText, setFilterText] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | ProviderId>('all');
  const [isDragging, setIsDragging] = useState(false);

  const [selectedAlbum, setSelectedAlbum] = useState<UnifiedAlbum | null>(null);
  const [albumTracks, setAlbumTracks] = useState<UnifiedTrack[]>([]);
  const [loadingAlbum, setLoadingAlbum] = useState(false);

  const combinedTracks = useMemo(() => {
    const savedTracks = library.filter((i) => i.isSaved).map((i) => i.track);
    return deduplicateTracks([...localTracks, ...savedTracks]);
  }, [library, localTracks]);

  const recentlyAddedTracks = useMemo(() => {
    const timestampByKey = new Map<string, number>();
    for (const item of library) {
      if (item.isSaved) {
        const ts = Date.parse(item.savedAt) || 0;
        timestampByKey.set(item.track.internalId, ts);
      }
    }
    for (const lt of localTracks) {
      const ts = lt.releaseDate ? Date.parse(lt.releaseDate) || 0 : 0;
      if (!timestampByKey.has(lt.internalId)) {
        timestampByKey.set(lt.internalId, ts);
      }
    }
    return [...combinedTracks].sort(
      (a, b) => (timestampByKey.get(b.internalId) || 0) - (timestampByKey.get(a.internalId) || 0),
    );
  }, [combinedTracks, library, localTracks]);

  const derivedAlbums = useMemo(() => {
    const map = new Map<string, UnifiedAlbum>();
    for (const entry of savedAlbums) {
      map.set(entry.album.internalId, entry.album);
    }
    for (const track of combinedTracks) {
      if (!track.album) continue;
      const key = track.albumId
        ? `${track.provider}_album:${track.albumId}`
        : `derived:${track.provider}:${track.album.toLowerCase()}:${track.artist.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          internalId: key,
          provider: track.provider,
          providerAlbumId: track.albumId || key,
          title: track.album,
          artist: track.artist,
          artworkUrl: track.artworkUrl,
          releaseDate: track.releaseDate,
        });
      }
    }
    return Array.from(map.values());
  }, [savedAlbums, combinedTracks]);

  const activeSourceTracks = tab === 'recent' ? recentlyAddedTracks : combinedTracks;

  const visibleTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return activeSourceTracks.filter((track) => {
      if (providerFilter !== 'all' && track.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        track.title.toLowerCase().includes(q) ||
        track.artist.toLowerCase().includes(q) ||
        (track.album && track.album.toLowerCase().includes(q))
      );
    });
  }, [activeSourceTracks, filterText, providerFilter]);

  const visibleAlbums = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return derivedAlbums.filter((album) => {
      if (providerFilter !== 'all' && album.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        album.title.toLowerCase().includes(q) ||
        album.artist.toLowerCase().includes(q)
      );
    });
  }, [derivedAlbums, filterText, providerFilter]);

  const visibleArtists = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return favouriteArtists
      .map((entry) => entry.artist)
      .filter((artist) => {
        if (providerFilter !== 'all' && artist.provider !== providerFilter) return false;
        if (!q) return true;
        return artist.name.toLowerCase().includes(q);
      });
  }, [favouriteArtists, filterText, providerFilter]);

  const openAlbum = async (album: UnifiedAlbum) => {
    setSelectedAlbum(album);
    const localMatches = combinedTracks.filter(
      (t) =>
        (album.providerAlbumId && t.albumId === album.providerAlbumId) ||
        (t.album &&
          t.album.toLowerCase() === album.title.toLowerCase() &&
          t.artist.toLowerCase() === album.artist.toLowerCase()),
    );

    if (album.provider === 'internet_archive' && !album.internalId.startsWith('derived:')) {
      setLoadingAlbum(true);
      try {
        const fetched = await getInternetArchiveAlbumTracks(album.providerAlbumId);
        setAlbumTracks(fetched.length > 0 ? fetched : localMatches);
      } catch {
        setAlbumTracks(localMatches);
      } finally {
        setLoadingAlbum(false);
      }
      return;
    }

    if (album.provider === 'audius' && !album.internalId.startsWith('derived:')) {
      setLoadingAlbum(true);
      try {
        const fetched = await getAudiusPlaylistTracks(album.providerAlbumId);
        setAlbumTracks(fetched.length > 0 ? fetched : localMatches);
      } catch {
        setAlbumTracks(localMatches);
      } finally {
        setLoadingAlbum(false);
      }
      return;
    }

    setAlbumTracks(localMatches);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      importLocalFiles(e.dataTransfer.files).catch((err) =>
        showToast(err instanceof Error ? err.message : 'Unable to import dropped files'),
      );
    }
  };

  if (selectedAlbum) {
    const saved = isAlbumSaved(selectedAlbum.internalId);
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedAlbum(null)}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Library</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end gap-6 pb-6 border-b border-white/[0.07]">
          <Artwork
            src={selectedAlbum.artworkUrl}
            alt={selectedAlbum.title}
            sizeClass="w-36 h-36 sm:w-44 sm:h-44"
            roundedClass="rounded-xl"
            isLocalFallback={selectedAlbum.provider === 'local'}
          />
          <div className="space-y-2 min-w-0">
            <p className="text-xs text-[#A1A1AA]">
              {PROVIDER_LABELS[selectedAlbum.provider]} · Album
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6] truncate">
              {selectedAlbum.title}
            </h1>
            <p className="text-sm text-[#A1A1AA]">
              {selectedAlbum.artist}
              {selectedAlbum.releaseDate ? ` · ${selectedAlbum.releaseDate}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              {albumTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => playTrack(albumTracks[0], albumTracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play Album</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleSaveAlbum(selectedAlbum)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                  saved
                    ? 'bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8]'
                    : 'border border-white/[0.15] text-[#F4F4F6] hover:bg-white/[0.06]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" fill={saved ? 'currentColor' : 'none'} />
                <span>{saved ? 'Saved' : 'Save Album'}</span>
              </button>
            </div>
          </div>
        </div>

        {loadingAlbum ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : albumTracks.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center text-sm text-[#71717A]">
            No tracks resolved for this album.
          </div>
        ) : (
          <div className="space-y-0.5">
            {albumTracks.map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={albumTracks}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Your Library
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 font-mono-tabular">
            {combinedTracks.length} track{combinedTracks.length === 1 ? '' : 's'} · {derivedAlbums.length} album{derivedAlbums.length === 1 ? '' : 's'} · {localTracks.length} local ({formatBytes(localStorageBytes)})
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(tab === 'tracks' || tab === 'recent') && visibleTracks.length > 0 && (
            <button
              type="button"
              onClick={() => playTrack(visibleTracks[0], visibleTracks)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Play All</span>
            </button>
          )}
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/[0.15] bg-[#111114] hover:bg-white/[0.06] text-xs font-medium text-[#F4F4F6] cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Import Local Audio</span>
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

      {/* Library Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg overflow-x-auto">
          {(
            [
              { id: 'tracks', label: 'Tracks' },
              { id: 'recent', label: 'Recently Added' },
              { id: 'albums', label: 'Albums' },
              { id: 'artists', label: 'Artists' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#F4F4F6] text-[#070709]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'artists' && (
          <button
            type="button"
            onClick={() => setActiveNav('artists')}
            className="text-xs font-medium text-[#38BDF8] hover:underline"
          >
            Browse Full Artist Directory
          </button>
        )}
      </div>

      {/* Dropzone for Local Music */}
      {(tab === 'tracks' || tab === 'recent') && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isDragging
              ? 'border-[#38BDF8] bg-[#38BDF8]/10'
              : 'border-white/[0.12] bg-[#111114]/60'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-[#A1A1AA]" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">
                Drop MP3, WAV, FLAC, M4A, or OGG files here
              </p>
              <p className="text-xs text-[#71717A]">
                Stored privately in your browser IndexedDB for instant offline playback and equalizer tuning.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Provider Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter your library..."
            className="w-full bg-[#111114] border border-white/[0.08] rounded-lg pl-10 pr-4 py-2 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-[#38BDF8]/50"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg overflow-x-auto">
          {PROVIDER_FILTER_TABS.map((pf) => (
            <button
              key={pf.id}
              type="button"
              onClick={() => setProviderFilter(pf.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                providerFilter === pf.id
                  ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              {pf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      {(tab === 'tracks' || tab === 'recent') && (
        visibleTracks.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-10 text-center space-y-4">
            <div className="space-y-1">
              <p className="text-base font-medium text-[#F4F4F6]">
                {combinedTracks.length === 0
                  ? 'Your unified library is empty'
                  : 'No tracks match your current filter'}
              </p>
              <p className="text-xs text-[#71717A]">
                {combinedTracks.length === 0
                  ? 'Import local audio files or bookmark tracks from Home, Explore, and Search.'
                  : 'Try clearing your filter or switching providers.'}
              </p>
            </div>
            {combinedTracks.length === 0 && (
              <button
                type="button"
                onClick={() => setActiveNav('explore')}
                className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
              >
                Discover Music
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleTracks.map((track, idx) => (
              <TrackRow
                key={track.internalId}
                track={track}
                index={idx}
                queueContext={visibleTracks}
                onRemove={
                  track.provider === 'local'
                    ? () => removeLocalTrack(track.providerTrackId)
                    : undefined
                }
                removeLabel="Delete local file"
              />
            ))}
          </div>
        )
      )}

      {tab === 'albums' && (
        visibleAlbums.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-10 text-center space-y-3">
            <Disc3 className="w-8 h-8 text-[#52525B] mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#F4F4F6]">No albums saved yet</p>
            <p className="text-xs text-[#71717A]">
              Save albums from Search or import tagged local albums to see them organized here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {visibleAlbums.map((album) => {
              const saved = isAlbumSaved(album.internalId);
              return (
                <div
                  key={album.internalId}
                  className="group space-y-2 p-2.5 rounded-xl border border-white/[0.06] bg-[#111114]/60 hover:bg-white/[0.04] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openAlbum(album)}
                    className="w-full text-left space-y-2"
                  >
                    <Artwork
                      src={album.artworkUrl}
                      alt={album.title}
                      sizeClass="w-full aspect-square"
                      isLocalFallback={album.provider === 'local'}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F4F6] truncate">
                        {album.title}
                      </p>
                      <p className="text-xs text-[#A1A1AA] truncate">
                        {album.artist} · {PROVIDER_LABELS[album.provider]}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSaveAlbum(album)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded ${
                      saved
                        ? 'text-[#38BDF8] bg-[#38BDF8]/10'
                        : 'text-[#71717A] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Bookmark className="w-3 h-3" fill={saved ? 'currentColor' : 'none'} />
                    <span>{saved ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'artists' && (
        visibleArtists.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#F4F4F6]">No followed artists yet</p>
            <p className="text-xs text-[#71717A]">
              Follow artists from Home, Search, or the Artists directory to track them here.
            </p>
            <button
              type="button"
              onClick={() => setActiveNav('artists')}
              className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
            >
              Open Artists
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {visibleArtists.map((artist) => (
              <div
                key={artist.internalId}
                className="text-center space-y-2.5 p-3 rounded-xl border border-white/[0.06] bg-[#111114]/60"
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
                <button
                  type="button"
                  onClick={() => toggleFavouriteArtist(artist)}
                  className="w-full py-1 rounded-md text-[11px] font-medium text-[#38BDF8] bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 transition-colors inline-flex items-center justify-center gap-1"
                >
                  <Heart className="w-3 h-3" fill="currentColor" />
                  <span>Following</span>
                </button>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
