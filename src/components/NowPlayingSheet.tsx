import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlignLeft,
  ChevronDown,
  ExternalLink,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../lib/format';
import {
  fetchTrackLyrics,
  findActiveLyricIndex,
  searchManualLyrics,
} from '../lib/lyricsService';
import {
  PLAYABILITY_LABELS,
  PROVIDER_LABELS,
  type LyricsResult,
} from '../types/music';
import { Artwork } from './Artwork';

type SheetTab = 'player' | 'lyrics' | 'queue';

export function NowPlayingSheet() {
  const {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    isNowPlayingOpen,
    setIsNowPlayingOpen,
    playbackError,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlayer();

  const { isFavourite, toggleFavouriteTrack, setActiveNav, preferences } = useAura();
  const [activeTab, setActiveTab] = useState<SheetTab>('player');

  // Lyrics state
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState(true);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<LyricsResult[]>([]);
  const [manualSearching, setManualSearching] = useState(false);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!currentTrack || !isNowPlayingOpen) return;
    const controller = new AbortController();
    setLyricsLoading(true);
    setLyricsError(null);
    setManualResults([]);
    setManualQuery(`${currentTrack.title} ${currentTrack.artist}`);

    fetchTrackLyrics(currentTrack, controller.signal)
      .then((res) => {
        setLyrics(res);
        if (!res) {
          setLyricsError('No synced or plain lyrics matched this recording.');
        }
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError') return;
        setLyrics(null);
        setLyricsError('Unable to reach LRCLIB lyrics service.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLyricsLoading(false);
      });

    return () => controller.abort();
  }, [currentTrack?.internalId, isNowPlayingOpen]);

  const activeLyricIdx = useMemo(() => {
    if (!lyrics || lyrics.lines.length === 0) return -1;
    return findActiveLyricIndex(lyrics.lines, currentTime);
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (activeTab !== 'lyrics' || !autoSync || activeLyricIdx < 0) return;
    activeLineRef.current?.scrollIntoView({
      behavior: preferences.reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [activeTab, autoSync, activeLyricIdx, preferences.reducedMotion]);

  if (!currentTrack) return null;

  const fav = isFavourite(currentTrack.internalId);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleManualLyricsSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    setManualSearching(true);
    try {
      const found = await searchManualLyrics(manualQuery);
      setManualResults(found);
      if (found.length === 0) {
        setLyricsError(`No LRCLIB results for "${manualQuery.trim()}".`);
      }
    } catch {
      setLyricsError('Manual lyric search failed.');
    } finally {
      setManualSearching(false);
    }
  };

  return (
    <AnimatePresence>
      {isNowPlayingOpen && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 bg-[#070709] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between border-b border-white/[0.06] shrink-0 gap-3">
            <button
              type="button"
              onClick={() => setIsNowPlayingOpen(false)}
              aria-label="Minimize Now Playing"
              className="min-h-[44px] min-w-[44px] flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
            >
              <ChevronDown className="w-5 h-5" />
              <span className="hidden sm:inline">Close</span>
            </button>

            <div className="flex items-center gap-1 p-1 bg-[#111114] border border-white/[0.08] rounded-lg">
              {(
                [
                  { id: 'player', label: 'Player' },
                  { id: 'lyrics', label: 'Lyrics' },
                  { id: 'queue', label: `Queue (${queue.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#F4F4F6] text-[#070709]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setIsNowPlayingOpen(false);
                  setActiveNav('settings');
                }}
                aria-label="Audio Equalizer Settings"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${
                  preferences.eqEnabled ? 'text-[#38BDF8]' : 'text-[#71717A] hover:text-[#F4F4F6]'
                }`}
                title="Equalizer Settings"
              >
                <Sliders className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'lyrics' ? 'player' : 'lyrics')}
                aria-label="Toggle Lyrics View"
                className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-colors ${
                  activeTab === 'lyrics' ? 'bg-white/[0.1] text-[#38BDF8]' : 'text-[#71717A] hover:text-[#F4F4F6]'
                }`}
                title="Lyrics"
              >
                <AlignLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'queue' ? 'player' : 'queue')}
                aria-label="Toggle Queue View"
                className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-colors ${
                  activeTab === 'queue' ? 'bg-white/[0.1] text-[#38BDF8]' : 'text-[#71717A] hover:text-[#F4F4F6]'
                }`}
                title="Queue"
              >
                <ListMusic className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto aura-scrollbar px-6 py-6 flex justify-center">
            {activeTab === 'queue' ? (
              <div className="w-full max-w-xl space-y-3 self-start">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                  <h2 className="font-display text-base font-semibold">Up Next</h2>
                  <span className="text-xs font-mono-tabular text-[#71717A]">
                    {queue.length} track{queue.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="space-y-1">
                  {queue.map((item, idx) => {
                    const active = idx === currentIndex;
                    return (
                      <button
                        key={`${item.internalId}-${idx}`}
                        type="button"
                        onClick={() => playTrack(item, queue)}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-lg text-left transition-colors ${
                          active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <Artwork
                          src={item.artworkUrl}
                          alt={item.title}
                          sizeClass="w-10 h-10"
                          isLocalFallback={item.provider === 'local'}
                        />
                        <div className="min-w-0 flex-1">
                          <p className={`text-sm truncate ${active ? 'font-semibold text-[#38BDF8]' : 'text-[#F4F4F6]'}`}>
                            {item.title}
                          </p>
                          <p className="text-xs text-[#A1A1AA] truncate">
                            {item.artist} · {PROVIDER_LABELS[item.provider]}
                          </p>
                        </div>
                        <span className="text-xs font-mono-tabular text-[#71717A]">
                          {formatDuration(item.durationSeconds)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : activeTab === 'lyrics' ? (
              <div className="w-full max-w-2xl space-y-6 self-start pb-10">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
                  <div className="flex items-center gap-3 min-w-0">
                    <Artwork
                      src={currentTrack.artworkUrl}
                      alt={currentTrack.title}
                      sizeClass="w-11 h-11"
                      isLocalFallback={currentTrack.provider === 'local'}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F4F4F6] truncate">
                        {currentTrack.title}
                      </p>
                      <p className="text-xs text-[#A1A1AA] truncate">
                        {currentTrack.artist} · LRCLIB
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {lyrics && lyrics.lines.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAutoSync((prev) => !prev)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          autoSync
                            ? 'border-[#38BDF8]/60 bg-[#38BDF8]/10 text-[#38BDF8]'
                            : 'border-white/[0.12] text-[#A1A1AA]'
                        }`}
                      >
                        {autoSync ? 'Auto-Sync On' : 'Auto-Sync Off'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                  </div>
                </div>

                {/* Manual Search Bar */}
                <form onSubmit={handleManualLyricsSearch} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={manualQuery}
                      onChange={(e) => setManualQuery(e.target.value)}
                      placeholder="Search LRCLIB manually (song & artist)..."
                      className="w-full bg-[#111114] border border-white/[0.1] rounded-lg pl-9 pr-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-[#38BDF8]/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={manualSearching}
                    className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.06] disabled:opacity-40"
                  >
                    {manualSearching ? 'Searching...' : 'Find Lyrics'}
                  </button>
                </form>

                {manualResults.length > 0 && (
                  <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-3 space-y-1.5">
                    <p className="text-xs font-medium text-[#A1A1AA] px-2">Select a match</p>
                    {manualResults.map((cand, i) => (
                      <button
                        key={`${cand.id || i}-${cand.trackName}`}
                        type="button"
                        onClick={() => {
                          setLyrics(cand);
                          setManualResults([]);
                          setLyricsError(null);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-white/[0.06] text-left text-xs"
                      >
                        <span className="truncate text-[#F4F4F6]">
                          {cand.trackName} — {cand.artistName}
                        </span>
                        <span className="text-[#38BDF8] shrink-0 ml-2">
                          {cand.lines.length > 0 ? 'Synced' : cand.instrumental ? 'Instrumental' : 'Plain'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {lyricsLoading ? (
                  <div className="space-y-3 py-6">
                    {Array.from({ length: 8 }).map((_, idx) => (
                      <div key={idx} className="h-6 rounded bg-white/[0.04] animate-pulse w-3/4" />
                    ))}
                  </div>
                ) : lyrics?.instrumental ? (
                  <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center space-y-1">
                    <p className="text-sm font-medium text-[#F4F4F6]">Instrumental Track</p>
                    <p className="text-xs text-[#71717A]">
                      This recording is marked as instrumental in LRCLIB.
                    </p>
                  </div>
                ) : lyrics && lyrics.lines.length > 0 ? (
                  <div className="space-y-2 py-2">
                    <p className="text-[11px] text-[#71717A] mb-3">
                      Synced lyrics · Click any line to jump to that timestamp
                    </p>
                    {lyrics.lines.map((line, idx) => {
                      const isActive = idx === activeLyricIdx;
                      const isPast = activeLyricIdx >= 0 && idx < activeLyricIdx;
                      return (
                        <button
                          key={`${line.timeSeconds}-${idx}`}
                          ref={isActive ? activeLineRef : undefined}
                          type="button"
                          onClick={() => seekTo(line.timeSeconds)}
                          className={`w-full text-left px-3 py-2 rounded-lg transition-all duration-150 flex items-baseline gap-3 ${
                            isActive
                              ? 'bg-white/[0.06] text-[#F4F4F6] text-lg sm:text-xl font-semibold'
                              : isPast
                                ? 'text-[#52525B] hover:text-[#A1A1AA] text-base'
                                : 'text-[#A1A1AA] hover:text-[#F4F4F6] text-base'
                          }`}
                        >
                          <span
                            className={`text-[11px] font-mono-tabular shrink-0 ${
                              isActive ? 'text-[#38BDF8]' : 'text-[#52525B]'
                            }`}
                          >
                            {formatDuration(line.timeSeconds)}
                          </span>
                          <span>{line.text}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : lyrics?.plainLyrics ? (
                  <div className="space-y-2 whitespace-pre-line text-sm sm:text-base leading-relaxed text-[#E4E4E7] bg-[#111114]/60 border border-white/[0.07] rounded-xl p-6">
                    {lyrics.plainLyrics}
                  </div>
                ) : (
                  <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-8 text-center space-y-2">
                    <p className="text-sm font-medium text-[#F4F4F6]">Lyrics Unavailable</p>
                    <p className="text-xs text-[#71717A]">
                      {lyricsError || 'Try searching manually above using the song title and artist.'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full max-w-md flex flex-col items-center justify-center space-y-6">
                <Artwork
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  sizeClass="w-64 h-64 sm:w-80 sm:h-80"
                  roundedClass="rounded-2xl"
                  isLocalFallback={currentTrack.provider === 'local'}
                />

                <div className="w-full flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#71717A] mb-1 truncate">
                      {PROVIDER_LABELS[currentTrack.provider]} · {PLAYABILITY_LABELS[currentTrack.playabilityStatus]}
                      {currentTrack.versionLabel && currentTrack.versionLabel !== 'Original'
                        ? ` · ${currentTrack.versionLabel}`
                        : ''}
                    </p>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F4F4F6] truncate">
                      {currentTrack.title}
                    </h2>
                    <p className="text-sm text-[#A1A1AA] truncate mt-1">
                      {currentTrack.artist}
                      {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleFavouriteTrack(currentTrack)}
                    aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
                    className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-white/[0.06] ${
                      fav ? 'text-[#38BDF8]' : 'text-[#F4F4F6]'
                    }`}
                  >
                    <Heart className="w-5 h-5" fill={fav ? 'currentColor' : 'none'} />
                  </button>
                </div>

                {playbackError && (
                  <div className="w-full border border-white/10 bg-[#111114] rounded-lg px-3.5 py-2.5 text-xs text-[#A1A1AA] flex items-center justify-between gap-3">
                    <span>{playbackError}</span>
                    {currentTrack.externalUrl && (
                      <a
                        href={currentTrack.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#38BDF8] font-medium shrink-0 hover:underline"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {/* Scrubber */}
                <div className="w-full space-y-1.5">
                  <div className="relative w-full h-5 flex items-center">
                    <div className="w-full h-1.5 bg-white/[0.12] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#38BDF8] rounded-full"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={duration || 1}
                      step={0.5}
                      value={currentTime}
                      disabled={duration <= 0}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Seek track position"
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <div className="flex justify-between text-xs font-mono-tabular text-[#71717A]">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(duration)}</span>
                  </div>
                </div>

                {/* Controls */}
                <div className="w-full flex items-center justify-between px-2">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label="Toggle shuffle"
                    className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg ${
                      shuffle ? 'text-[#38BDF8]' : 'text-[#71717A]'
                    }`}
                  >
                    <Shuffle className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={prevTrack}
                    aria-label="Previous track"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#F4F4F6]"
                  >
                    <SkipBack className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-14 h-14 rounded-full bg-[#F4F4F6] text-[#070709] hover:bg-white flex items-center justify-center transition-transform active:scale-95"
                  >
                    {isBuffering ? (
                      <Loader2 className="w-6 h-6 animate-spin text-[#070709]" />
                    ) : isPlaying ? (
                      <Pause className="w-6 h-6" />
                    ) : (
                      <Play className="w-6 h-6 ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={nextTrack}
                    aria-label="Next track"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#F4F4F6]"
                  >
                    <SkipForward className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label={`Repeat: ${repeat}`}
                    className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg ${
                      repeat !== 'off' ? 'text-[#38BDF8]' : 'text-[#71717A]'
                    }`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="w-5 h-5" />
                    ) : (
                      <Repeat className="w-5 h-5" />
                    )}
                  </button>
                </div>

                {/* Volume Row */}
                <div className="w-full flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className="w-9 h-9 flex items-center justify-center text-[#A1A1AA]"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <div className="relative flex-1 h-5 flex items-center">
                    <div className="w-full h-1 bg-white/[0.12] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#A1A1AA] rounded-full"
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
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
