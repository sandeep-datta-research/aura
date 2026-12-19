import { extractTrackVersionInfo } from './format';
import { getCachedResult, setCachedResult } from './providerCache';
import type { LyricsLine, LyricsResult, UnifiedTrack } from '../types/music';

interface LrclibApiItem {
  id?: number;
  trackName?: string;
  name?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const LRC_LINE_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

export function parseLrc(syncedLyrics: string | null | undefined): LyricsLine[] {
  if (!syncedLyrics) return [];
  const lines: LyricsLine[] = [];

  for (const rawLine of syncedLyrics.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(LRC_LINE_RE)];
    if (matches.length === 0) continue;

    const text = rawLine.replace(LRC_LINE_RE, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracRaw = m[3] || '0';
      const millis = Number(fracRaw.padEnd(3, '0').slice(0, 3));
      if (Number.isNaN(mins) || Number.isNaN(secs) || Number.isNaN(millis)) continue;
      const timeSeconds = mins * 60 + secs + millis / 1000;
      lines.push({ timeSeconds, text });
    }
  }

  lines.sort((a, b) => a.timeSeconds - b.timeSeconds);
  return lines;
}

export function findActiveLyricIndex(lines: LyricsLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  const target = currentTime + 0.15;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeSeconds <= target) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

function toLyricsResult(item: LrclibApiItem): LyricsResult {
  const syncedLyrics = item.syncedLyrics || null;
  const plainLyrics = item.plainLyrics || null;
  return {
    id: item.id,
    trackName: item.trackName || item.name || 'Unknown Track',
    artistName: item.artistName || 'Unknown Artist',
    albumName: item.albumName,
    duration: item.duration,
    instrumental: Boolean(item.instrumental),
    plainLyrics,
    syncedLyrics,
    lines: parseLrc(syncedLyrics),
    source: 'lrclib',
  };
}

function pickBestLyricsMatch(items: LrclibApiItem[], targetDuration?: number): LrclibApiItem | null {
  const usable = items.filter((i) => i.syncedLyrics || i.plainLyrics || i.instrumental);
  if (usable.length === 0) return null;

  const scored = [...usable].sort((a, b) => {
    const aSync = a.syncedLyrics ? 100 : a.plainLyrics ? 40 : 0;
    const bSync = b.syncedLyrics ? 100 : b.plainLyrics ? 40 : 0;
    const aDurPenalty =
      targetDuration && a.duration ? Math.min(50, Math.abs(a.duration - targetDuration)) : 0;
    const bDurPenalty =
      targetDuration && b.duration ? Math.min(50, Math.abs(b.duration - targetDuration)) : 0;
    return (bSync - bDurPenalty) - (aSync - aDurPenalty);
  });
  return scored[0] || null;
}

export async function fetchTrackLyrics(
  track: UnifiedTrack,
  signal?: AbortSignal,
): Promise<LyricsResult | null> {
  const cacheKey = `lyrics:${track.internalId}`;
  const cached = getCachedResult<LyricsResult | null>(cacheKey);
  if (cached !== null) return cached;

  const cleanTitle = track.title
    .replace(/\s*[\(\[][^)\]]*(?:official|video|audio|hd|remaster|lyric)[^)\]]*[\)\]]/gi, '')
    .trim();
  const baseTitle = extractTrackVersionInfo(cleanTitle).canonicalTitle || cleanTitle;
  const primaryArtist = track.artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0].trim() || track.artist;

  try {
    const params = new URLSearchParams({
      track_name: cleanTitle || track.title,
      artist_name: primaryArtist,
    });
    if (track.album && !track.album.endsWith('Single') && track.album !== 'Audius Stream') {
      params.set('album_name', track.album);
    }
    if (track.durationSeconds > 0) {
      params.set('duration', String(Math.round(track.durationSeconds)));
    }

    const getResp = await fetch(`/api/lyrics/get?${params.toString()}`, { signal });
    if (getResp.ok) {
      const data = (await getResp.json()) as LrclibApiItem;
      const parsed = toLyricsResult(data);
      if (parsed.lines.length > 0 || parsed.plainLyrics || parsed.instrumental) {
        setCachedResult(cacheKey, parsed, 15 * 60 * 1000);
        return parsed;
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
  }

  // Fallback to LRCLIB search with cleaned query
  try {
    const searchQuery = `${baseTitle} ${primaryArtist}`.trim();
    const searchResp = await fetch(
      `/api/lyrics/search?q=${encodeURIComponent(searchQuery)}`,
      { signal },
    );
    if (searchResp.ok) {
      const items = (await searchResp.json()) as LrclibApiItem[];
      const best = pickBestLyricsMatch(items, track.durationSeconds);
      if (best) {
        const parsed = toLyricsResult(best);
        setCachedResult(cacheKey, parsed, 15 * 60 * 1000);
        return parsed;
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
  }

  if (track.provider === 'youtube_music') {
    try {
      const response = await fetch(
        `/api/providers/youtube_music/lyrics/${encodeURIComponent(track.providerTrackId)}`,
        { signal },
      );
      if (response.ok) {
        const data = (await response.json()) as { lyrics?: string | null };
        if (data.lyrics?.trim()) {
          const result: LyricsResult = {
            trackName: track.title,
            artistName: track.artist,
            albumName: track.album,
            duration: track.durationSeconds || undefined,
            instrumental: false,
            plainLyrics: data.lyrics,
            syncedLyrics: null,
            lines: [],
            source: 'youtube_music',
          };
          setCachedResult(cacheKey, result, 15 * 60 * 1000);
          return result;
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
    }
  }

  return null;
}

export async function searchManualLyrics(
  query: string,
  signal?: AbortSignal,
): Promise<LyricsResult[]> {
  const clean = query.trim();
  if (!clean) return [];
  const resp = await fetch(`/api/lyrics/search?q=${encodeURIComponent(clean)}`, { signal });
  if (!resp.ok) {
    throw new Error('Lyrics search failed');
  }
  const items = (await resp.json()) as LrclibApiItem[];
  return items
    .filter((i) => i.syncedLyrics || i.plainLyrics || i.instrumental)
    .map(toLyricsResult);
}
