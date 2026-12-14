import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trash2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import { PROVIDER_LABELS } from '../types/music';
import { Artwork } from './Artwork';

export function QueueDrawer() {
  const {
    queue,
    currentIndex,
    isQueueOpen,
    setIsQueueOpen,
    playTrack,
    removeFromQueue,
    clearQueue,
  } = usePlayer();

  return (
    <AnimatePresence>
      {isQueueOpen && (
        <motion.aside
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed top-0 right-0 bottom-[84px] w-80 max-w-[90vw] bg-[#0B0B0E] border-l border-white/[0.08] z-40 flex flex-col"
        >
          <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F4F6]">
                Playback Queue
              </h2>
              <p className="text-xs font-mono-tabular text-[#71717A] mt-0.5">
                {queue.length} track{queue.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {queue.length > 1 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] rounded-md hover:bg-white/[0.06] transition-colors"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsQueueOpen(false)}
                aria-label="Close queue"
                className="w-8 h-8 flex items-center justify-center rounded-md text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto aura-scrollbar p-3 space-y-1">
            {queue.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#71717A]">
                Your queue is empty. Play a track or add songs to queue.
              </div>
            ) : (
              queue.map((track, idx) => {
                const isCurrent = idx === currentIndex;
                return (
                  <div
                    key={`${track.internalId}-${idx}`}
                    className={`group flex items-center gap-2.5 p-2 rounded-lg transition-colors ${
                      isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(track, queue)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <Artwork
                        src={track.artworkUrl}
                        alt={track.title}
                        sizeClass="w-9 h-9"
                        roundedClass="rounded-md"
                        isLocalFallback={track.provider === 'local'}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs truncate ${
                            isCurrent ? 'font-semibold text-white' : 'text-[#F4F4F6]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-[11px] text-[#71717A] truncate">
                          {track.artist} · {PROVIDER_LABELS[track.provider]}
                        </p>
                      </div>
                    </button>
                    <span className="text-[11px] font-mono-tabular text-[#71717A]">
                      {formatDuration(track.durationSeconds)}
                    </span>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        aria-label={`Remove ${track.title} from queue`}
                        className="w-7 h-7 flex items-center justify-center rounded text-[#71717A] opacity-0 group-hover:opacity-100 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
