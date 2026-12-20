import React from 'react';
import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import { PROVIDER_LABELS } from '../types/music';
import { Artwork } from './Artwork';

export function PlayerBar() {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    isYouTubePlayerOpen,
    openYouTubePlayer,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    isQueueOpen,
    setIsQueueOpen,
    setIsNowPlayingOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlayer();

  const { isFavourite, toggleFavouriteTrack } = useAura();
  const fav = currentTrack ? isFavourite(currentTrack.internalId) : false;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <>
      {/* Mobile Compact Mini Player */}
      {currentTrack && (
        <div className="lg:hidden fixed bottom-14 left-0 right-0 z-20 px-2 pb-1.5">
          <div className="bg-[#141418]/95 backdrop-blur-md border border-white/[0.1] rounded-xl px-3 h-12 flex items-center gap-3 overflow-hidden relative">
            <div
              className="absolute bottom-0 left-0 h-[2px] bg-[#38BDF8] transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
            <button
              type="button"
              onClick={() => setIsNowPlayingOpen(true)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
            >
              <Artwork
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                sizeClass="w-8 h-8"
                roundedClass="rounded-md"
                isLocalFallback={currentTrack.provider === 'local'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#F4F4F6] truncate">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate">
                  {currentTrack.artist} · {PROVIDER_LABELS[currentTrack.provider]}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => toggleFavouriteTrack(currentTrack)}
              aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center ${
                fav ? 'text-[#38BDF8]' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Heart className="w-4 h-4" fill={fav ? 'currentColor' : 'none'} />
            </button>

            {currentTrack.provider === 'youtube_music' && !isYouTubePlayerOpen && (
              <button type="button" onClick={openYouTubePlayer} aria-label="Open YouTube player" title="Open YouTube player"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white">
                <Youtube className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#F4F4F6]"
            >
              {isBuffering ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#38BDF8]" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 ml-0.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Desktop Persistent Playback Bar */}
      <footer className="hidden lg:flex h-[84px] shrink-0 bg-[#0B0B0E] border-t border-white/[0.08] px-5 items-center justify-between gap-6 select-none z-30">
        {/* Left: Track Info */}
        <div className="w-[30%] min-w-0 flex items-center gap-3.5">
          {currentTrack ? (
            <>
              <button
                type="button"
                onClick={() => setIsNowPlayingOpen(true)}
                className="shrink-0 group relative rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
                aria-label="Open Now Playing view"
              >
                <Artwork
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  sizeClass="w-12 h-12"
                  isLocalFallback={currentTrack.provider === 'local'}
                />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setIsNowPlayingOpen(true)}
                  className="block text-left text-sm font-medium text-[#F4F4F6] hover:text-white truncate w-full"
                >
                  {currentTrack.title}
                </button>
                <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA] truncate mt-0.5">
                  <span className="truncate">{currentTrack.artist}</span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span className="text-[#71717A] shrink-0">
                    {PROVIDER_LABELS[currentTrack.provider]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleFavouriteTrack(currentTrack)}
                aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
                className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
                  fav ? 'text-[#38BDF8]' : 'text-[#71717A] hover:text-[#F4F4F6]'
                }`}
              >
                <Heart className="w-4 h-4" fill={fav ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3 text-[#52525B]">
              <Artwork alt="No track selected" sizeClass="w-12 h-12" />
              <div>
                <p className="text-sm font-medium text-[#71717A]">Nothing playing</p>
                <p className="text-xs text-[#52525B]">Select a track to begin</p>
              </div>
            </div>
          )}
        </div>

        {/* Center: Transport + Scrubber */}
        <div className="w-[40%] max-w-xl flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
              className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
                shuffle ? 'text-[#38BDF8]' : 'text-[#71717A] hover:text-[#A1A1AA]'
              }`}
              title={shuffle ? 'Shuffle on' : 'Shuffle off'}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={prevTrack}
              disabled={!currentTrack}
              aria-label="Previous track"
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-40 transition-colors"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              disabled={!currentTrack}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-9 h-9 rounded-full bg-[#F4F4F6] text-[#070709] hover:bg-white disabled:opacity-40 flex items-center justify-center transition-transform active:scale-95"
            >
              {isBuffering ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#070709]" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={nextTrack}
              disabled={!currentTrack}
              aria-label="Next track"
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-40 transition-colors"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode: ${repeat}`}
              className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
                repeat !== 'off' ? 'text-[#38BDF8]' : 'text-[#71717A] hover:text-[#A1A1AA]'
              }`}
              title={`Repeat: ${repeat}`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5">
            <span className="text-[11px] font-mono-tabular text-[#71717A] w-10 text-right">
              {formatDuration(currentTime)}
            </span>
            <div className="relative flex-1 h-4 flex items-center group">
              <div className="w-full h-1 bg-white/[0.12] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#38BDF8] rounded-full transition-all duration-75"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={currentTime}
                disabled={!currentTrack || duration <= 0}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Seek audio position"
                className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-default"
              />
            </div>
            <span className="text-[11px] font-mono-tabular text-[#71717A] w-10">
              {formatDuration(duration)}
            </span>
          </div>
        </div>

        {/* Right: Queue, Volume, Expand */}
        <div className="w-[30%] flex items-center justify-end gap-2">
          {currentTrack?.provider === 'youtube_music' && !isYouTubePlayerOpen && (
            <button type="button" onClick={openYouTubePlayer} aria-label="Open YouTube player" title="Open YouTube player"
              className="w-9 h-9 flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.06]">
              <Youtube className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsQueueOpen(!isQueueOpen)}
            aria-label="Toggle playback queue"
            className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
              isQueueOpen
                ? 'bg-white/[0.1] text-[#38BDF8]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06]'
            }`}
            title="Playback Queue"
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="w-9 h-9 flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <div className="relative w-20 h-4 flex items-center">
              <div className="w-full h-1 bg-white/[0.12] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E4E4E7] rounded-full"
                  style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                className="absolute inset-0 w-full opacity-0 cursor-pointer"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsNowPlayingOpen(true)}
            disabled={!currentTrack}
            aria-label="Expand Now Playing & Lyrics"
            title="Expand Now Playing & Lyrics"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-[#38BDF8] hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </>
  );
}
