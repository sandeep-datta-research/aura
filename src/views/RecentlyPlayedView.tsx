import React from 'react';
import { Clock, Play, Trash2 } from 'lucide-react';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { formatRelativeTime } from '../lib/format';

export function RecentlyPlayedView() {
  const { history, clearHistory, setActiveNav } = useAura();
  const { playTrack } = usePlayer();

  const tracks = history.map((h) => h.track);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Recently Played
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 font-mono-tabular">
            {history.length} recent play{history.length === 1 ? '' : 's'}
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playTrack(tracks[0], tracks)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Replay All</span>
            </button>
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-white/[0.12] text-xs font-medium text-[#A1A1AA] hover:text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>
        )}
      </div>

      {history.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-12 text-center space-y-3">
          <Clock className="w-8 h-8 text-[#52525B] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#F4F4F6]">No listening history yet</p>
          <p className="text-xs text-[#71717A]">
            Tracks you stream or play locally will appear here chronologically.
          </p>
          <button
            type="button"
            onClick={() => setActiveNav('explore')}
            className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium"
          >
            Start Listening
          </button>
        </div>
      ) : (
        <div className="space-y-0.5">
          {history.map((entry, idx) => (
            <TrackRow
              key={entry.id}
              track={entry.track}
              index={idx}
              queueContext={tracks}
              subtitleExtra={formatRelativeTime(entry.playedAt)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
