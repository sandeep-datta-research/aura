import React, { useMemo, useState } from 'react';
import { Heart, Play, Search as SearchIcon, Shuffle } from 'lucide-react';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';

export function FavouritesView() {
  const { library, setActiveNav } = useAura();
  const { playTrack } = usePlayer();
  const [filter, setFilter] = useState('');

  const favTracks = useMemo(
    () => library.filter((i) => i.isFavourite).map((i) => i.track),
    [library],
  );

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return favTracks;
    return favTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }, [favTracks, filter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Favourites
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 font-mono-tabular">
            {favTracks.length} favourited track{favTracks.length === 1 ? '' : 's'}
          </p>
        </div>

        {visible.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playTrack(visible[0], visible)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Play All</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const idx = Math.floor(Math.random() * visible.length);
                playTrack(visible[idx], visible);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.06]"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
          </div>
        )}
      </div>

      {favTracks.length > 0 && (
        <div className="relative max-w-md">
          <SearchIcon className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter favourites..."
            className="w-full bg-[#111114] border border-white/[0.08] rounded-lg pl-10 pr-4 py-2 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-white/25"
          />
        </div>
      )}

      {visible.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-12 text-center space-y-3">
          <Heart className="w-8 h-8 text-[#52525B] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#F4F4F6]">
            {favTracks.length === 0 ? 'No favourite songs yet' : 'No matching favourites'}
          </p>
          <p className="text-xs text-[#71717A]">
            Click the heart icon on any track to keep it here for quick playback.
          </p>
          {favTracks.length === 0 && (
            <button
              type="button"
              onClick={() => setActiveNav('home')}
              className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium"
            >
              Browse Trending
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-0.5">
          {visible.map((track, idx) => (
            <TrackRow
              key={track.internalId}
              track={track}
              index={idx}
              queueContext={visible}
            />
          ))}
        </div>
      )}
    </div>
  );
}
