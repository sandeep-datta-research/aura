import React, { useEffect, useState } from 'react';
import { Play, Shuffle } from 'lucide-react';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import {
  GENRE_AMBIENT_ARTWORK,
  GENRE_ELECTRONIC_ARTWORK,
} from '../lib/format';
import { getAudiusTrendingTracks } from '../providers/audiusAdapter';
import { getInternetArchiveFeatured } from '../providers/internetArchiveAdapter';
import { getJamendoTrending } from '../providers/jamendoAdapter';
import type { UnifiedTrack } from '../types/music';

type ExploreSource = 'audius' | 'internet_archive' | 'jamendo';

const GENRES: { id: string; label: string; image?: string }[] = [
  { id: 'All', label: 'All Genres' },
  { id: 'Electronic', label: 'Electronic', image: GENRE_ELECTRONIC_ARTWORK },
  { id: 'Ambient', label: 'Ambient', image: GENRE_AMBIENT_ARTWORK },
  { id: 'Hip-Hop/Rap', label: 'Hip-Hop & Rap' },
  { id: 'R&B/Soul', label: 'R&B & Soul' },
  { id: 'Pop', label: 'Pop' },
  { id: 'Rock', label: 'Rock' },
  { id: 'Alternative', label: 'Alternative' },
  { id: 'Jazz', label: 'Jazz' },
  { id: 'Classical', label: 'Classical' },
];

export function ExploreView() {
  const { providers } = useAura();
  const { playTrack } = usePlayer();
  const [source, setSource] = useState<ExploreSource>('audius');
  const [genre, setGenre] = useState('All');
  const [timeframe, setTimeframe] = useState<'week' | 'month' | 'allTime'>('week');
  const [tracks, setTracks] = useState<UnifiedTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const request =
      source === 'internet_archive'
        ? getInternetArchiveFeatured({ genre, limit: 24 }, controller.signal)
        : source === 'jamendo'
          ? getJamendoTrending({ genre, limit: 24 }, controller.signal)
          : getAudiusTrendingTracks({ genre, time: timeframe, limit: 24 }, controller.signal);

    request
      .then((res) => {
        if (!controller.signal.aborted) setTracks(res);
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load genre catalogue.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [source, genre, timeframe]);

  const handleShufflePlay = () => {
    if (tracks.length === 0) return;
    const idx = Math.floor(Math.random() * tracks.length);
    playTrack(tracks[idx], tracks);
  };

  const sources: { id: ExploreSource; label: string }[] = [
    { id: 'audius', label: 'Audius' },
    { id: 'internet_archive', label: 'Internet Archive' },
    ...(providers.jamendo.configured ? [{ id: 'jamendo' as const, label: 'Jamendo' }] : []),
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Explore
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Browse live independent and public-domain catalogues by source and genre.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg">
            {sources.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSource(s.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  source === s.id
                    ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {source === 'audius' && (
            <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg">
              {(
                [
                  { id: 'week', label: 'This Week' },
                  { id: 'month', label: 'This Month' },
                  { id: 'allTime', label: 'All Time' },
                ] as const
              ).map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    timeframe === tf.id
                      ? 'bg-[#F4F4F6] text-[#070709]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Featured Visual Genres + Genre Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {GENRES.map((g) => {
          const active = genre === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setGenre(g.id)}
              className={`relative overflow-hidden rounded-xl border text-left p-4 min-h-[84px] flex flex-col justify-end transition-all duration-150 ${
                active
                  ? 'border-[#38BDF8] bg-[#18181D]'
                  : 'border-white/[0.08] bg-[#111114] hover:border-white/20'
              }`}
            >
              {g.image && (
                <>
                  <img
                    src={g.image}
                    alt={g.label}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070709]/90 via-[#070709]/40 to-transparent" />
                </>
              )}
              <span className="relative z-10 text-sm font-medium text-[#F4F4F6]">
                {g.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-lg font-semibold text-[#F4F4F6]">
          {genre === 'All' ? 'Trending Across All Genres' : genre}
        </h2>
        {tracks.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playTrack(tracks[0], tracks)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Play All</span>
            </button>
            <button
              type="button"
              onClick={handleShufflePlay}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-6 text-sm text-[#A1A1AA]">
          {error}
        </div>
      ) : tracks.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center text-sm text-[#71717A]">
          No tracks found for this genre and source.
        </div>
      ) : (
        <div className="space-y-0.5">
          {tracks.map((track, idx) => (
            <TrackRow
              key={track.internalId}
              track={track}
              index={idx}
              queueContext={tracks}
            />
          ))}
        </div>
      )}
    </div>
  );
}
