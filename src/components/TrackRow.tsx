import React from 'react';
import {
  Bookmark,
  ExternalLink,
  Heart,
  ListPlus,
  Pause,
  Play,
  PlusSquare,
  Trash2,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import {
  PLAYABILITY_LABELS,
  PROVIDER_LABELS,
  type UnifiedTrack,
} from '../types/music';
import { Artwork } from './Artwork';

interface TrackRowProps {
  track: UnifiedTrack;
  index?: number;
  queueContext?: UnifiedTrack[];
  subtitleExtra?: string;
  onRemove?: () => void;
  removeLabel?: string;
}

export function TrackRow({
  track,
  index,
  queueContext,
  subtitleExtra,
  onRemove,
  removeLabel = 'Remove',
}: TrackRowProps) {
  const { currentTrack, isPlaying, playTrack, togglePlay, addToQueue } = usePlayer();
  const {
    isFavourite,
    isSaved,
    toggleFavouriteTrack,
    toggleSaveTrack,
    setPlaylistModalTrack,
    preferences,
  } = useAura();

  const isCurrent = currentTrack?.internalId === track.internalId;
  const isCurrentPlaying = isCurrent && isPlaying;
  const fav = isFavourite(track.internalId);
  const saved = isSaved(track.internalId);
  const compact = preferences.density === 'compact';

  const handleRowPlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playTrack(track, queueContext);
    }
  };

  return (
    <div
      className={`group flex items-center gap-3 px-3 ${
        compact ? 'py-2' : 'py-2.5'
      } rounded-lg transition-colors duration-150 ${
        isCurrent
          ? 'bg-white/[0.07]'
          : 'hover:bg-white/[0.04]'
      }`}
    >
      {typeof index === 'number' && (
        <button
          type="button"
          onClick={handleRowPlay}
          aria-label={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className="w-7 h-7 flex items-center justify-center shrink-0 text-xs font-mono-tabular text-[#71717A] group-hover:text-[#F4F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50 rounded"
        >
          {isCurrentPlaying ? (
            <Pause className="w-3.5 h-3.5 text-[#38BDF8]" />
          ) : (
            <>
              <span className={`group-hover:hidden ${isCurrent ? 'text-[#38BDF8]' : ''}`}>{index + 1}</span>
              <Play className="w-3.5 h-3.5 hidden group-hover:block text-[#F4F4F6]" />
            </>
          )}
        </button>
      )}

      <button
        type="button"
        onClick={handleRowPlay}
        className="relative shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
        aria-label={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      >
        <Artwork
          src={track.artworkUrl}
          alt={track.title}
          sizeClass={compact ? 'w-10 h-10' : 'w-11 h-11'}
          isLocalFallback={track.provider === 'local'}
        />
        {typeof index !== 'number' && (
          <span
            className={`absolute inset-0 bg-black/55 rounded-lg flex items-center justify-center transition-opacity duration-150 ${
              isCurrentPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isCurrentPlaying ? (
              <Pause className="w-4 h-4 text-[#38BDF8]" />
            ) : (
              <Play className="w-4 h-4 text-white ml-0.5" />
            )}
          </span>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={handleRowPlay}
          className={`block text-left text-sm font-medium truncate w-full transition-colors ${
            isCurrent ? 'text-[#38BDF8]' : 'text-[#F4F4F6] group-hover:text-white'
          }`}
        >
          {track.title}
        </button>
        <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA] truncate mt-0.5">
          <span className="truncate">{track.artist}</span>
          <span aria-hidden="true" className="text-[#52525B]">·</span>
          <span className="text-[#71717A] shrink-0">{PROVIDER_LABELS[track.provider]}</span>
          {track.versionLabel && track.versionLabel !== 'Original' && (
            <>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="text-[#38BDF8]/80 shrink-0">{track.versionLabel}</span>
            </>
          )}
          {track.playabilityStatus !== 'playable' && (
            <>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="text-[#71717A] shrink-0">
                {PLAYABILITY_LABELS[track.playabilityStatus]}
              </span>
            </>
          )}
          {subtitleExtra && (
            <>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="text-[#71717A] shrink-0">{subtitleExtra}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {track.externalUrl && track.playabilityStatus !== 'playable' && (
          <a
            href={track.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${track.title} on ${PROVIDER_LABELS[track.provider]}`}
            className="w-9 h-9 flex items-center justify-center rounded-lg text-[#71717A] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors"
            title={`Open in ${PROVIDER_LABELS[track.provider]}`}
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        )}

        <button
          type="button"
          onClick={() => toggleFavouriteTrack(track)}
          aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
          className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
            fav
              ? 'text-[#38BDF8]'
              : 'text-[#71717A] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:text-[#F4F4F6]'
          } hover:bg-white/[0.06]`}
          title={fav ? 'Favourited' : 'Favourite'}
        >
          <Heart className="w-4 h-4" fill={fav ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          onClick={() => toggleSaveTrack(track)}
          aria-label={saved ? 'Remove from library' : 'Save to library'}
          className={`hidden sm:flex w-9 h-9 items-center justify-center rounded-lg transition-colors ${
            saved
              ? 'text-[#38BDF8]'
              : 'text-[#71717A] opacity-0 group-hover:opacity-100 hover:text-[#F4F4F6]'
          } hover:bg-white/[0.06]`}
          title={saved ? 'Saved in Library' : 'Save to Library'}
        >
          <Bookmark className="w-4 h-4" fill={saved ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          onClick={() => setPlaylistModalTrack(track)}
          aria-label="Add to playlist"
          className="w-9 h-9 flex items-center justify-center rounded-lg text-[#71717A] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors"
          title="Add to Playlist"
        >
          <PlusSquare className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => addToQueue(track)}
          aria-label="Add to queue"
          className="hidden md:flex w-9 h-9 items-center justify-center rounded-lg text-[#71717A] opacity-0 group-hover:opacity-100 hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors"
          title="Add to Queue"
        >
          <ListPlus className="w-4 h-4" />
        </button>

        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={removeLabel}
            className="w-9 h-9 flex items-center justify-center rounded-lg text-[#71717A] hover:text-red-400 hover:bg-white/[0.06] transition-colors"
            title={removeLabel}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}

        <span className="w-12 text-right text-xs font-mono-tabular text-[#71717A] hidden sm:inline">
          {formatDuration(track.durationSeconds)}
        </span>
      </div>
    </div>
  );
}
