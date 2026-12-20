import type { PlayabilityStatus, ProviderId, TrackGroup, UnifiedTrack } from '../types/music';

export const DEFAULT_LOCAL_ARTWORK = '/src/assets/images/aura_local_cover_1797260387829.jpg';
export const HERO_STUDIO_ARTWORK = '/src/assets/images/aura_hero_acoustic_1797260387745.jpg';
export const GENRE_ELECTRONIC_ARTWORK = '/src/assets/images/aura_genre_electronic_1797260387045.jpg';
export const GENRE_AMBIENT_ARTWORK = '/src/assets/images/aura_genre_ambient_1797260387490.jpg';

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCount(count?: number): string {
  if (!count || count <= 0) return '0';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'item';
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/') || url.startsWith('blob:') || url.startsWith('data:image/')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const PLAYABILITY_RANK: Record<PlayabilityStatus, number> = {
  playable: 5,
  preview_only: 4,
  requires_auth: 3,
  requires_premium: 2,
  unavailable: 1,
};

const PROVIDER_RANK: Record<ProviderId, number> = {
  local: 8,
  audius: 7,
  youtube_music: 6.5,
  jamendo: 6,
  internet_archive: 5,
  jiosaavn: 4,
  soundcloud: 3,
  apple_music: 2,
  spotify: 1,
};

export function extractTrackVersionInfo(title: string): {
  canonicalTitle: string;
  versionLabel: string;
  isAlternate: boolean;
} {
  const raw = title.trim();
  const variantPattern =
    /\s*[\(\[]([^)\]]*(?:remix|edit|live|acoustic|instrumental|karaoke|slowed|reverb|sped up|vip|dub|mix|version|demo|remaster|session|cover)[^)\]]*)[\)\]]|\s+-\s+([^-\n]*(?:remix|edit|live|acoustic|instrumental|slowed|reverb|vip|dub|mix|version|demo|remaster)[^-\n]*)$/i;
  const match = raw.match(variantPattern);
  const label = (match?.[1] || match?.[2] || '').trim();
  const base = raw
    .replace(variantPattern, '')
    .replace(/\b(feat\.?|ft\.?)\s+[^([\n]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return {
    canonicalTitle: base || raw.toLowerCase(),
    versionLabel: label || 'Original',
    isAlternate: Boolean(label),
  };
}

export function scoreTrackPriority(track: UnifiedTrack): number {
  const playabilityScore = PLAYABILITY_RANK[track.playabilityStatus] * 1000;
  const providerScore = PROVIDER_RANK[track.provider] * 50;
  const artworkBonus = track.artworkUrl ? 10 : 0;
  const durationBonus = track.durationSeconds >= 45 ? 15 : 0;
  return playabilityScore + providerScore + artworkBonus + durationBonus;
}

/**
 * Deduplicates tracks cleanly by provider+providerTrackId first,
 * and avoids merging distinct recordings/remixes/live versions by comparing
 * normalized title + artist + duration bucket (within 3 seconds).
 */
export function deduplicateTracks(tracks: UnifiedTrack[]): UnifiedTrack[] {
  const seenKeys = new Set<string>();
  const seenSignatures = new Set<string>();
  const result: UnifiedTrack[] = [];

  for (const track of tracks) {
    if (seenKeys.has(track.internalId)) continue;
    seenKeys.add(track.internalId);

    const normTitle = track.title.trim().toLowerCase().replace(/\s+/g, ' ');
    const normArtist = track.artist.trim().toLowerCase().replace(/\s+/g, ' ');
    const durBucket = Math.round(track.durationSeconds / 3);
    const sig = `${track.provider}::${normTitle}::${normArtist}::${durBucket}`;

    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);
    result.push(track);
  }
  return result;
}

/**
 * Groups identical songs across providers as well as alternate versions / remixes
 * while always promoting full-length playable tracks to the primary slot.
 */
export function groupSearchTracks(tracks: UnifiedTrack[]): TrackGroup[] {
  const deduped = deduplicateTracks(tracks);
  const groups = new Map<string, UnifiedTrack[]>();

  for (const track of deduped) {
    const info = extractTrackVersionInfo(track.title);
    const normArtist = track.artist
      .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    const groupKey = `${info.canonicalTitle}::${normArtist || 'unknown'}`;
    const decorated: UnifiedTrack = track.versionLabel
      ? track
      : { ...track, versionLabel: info.versionLabel };

    const bucket = groups.get(groupKey);
    if (bucket) {
      bucket.push(decorated);
    } else {
      groups.set(groupKey, [decorated]);
    }
  }

  const output: TrackGroup[] = [];
  for (const [groupKey, members] of groups.entries()) {
    const sorted = [...members].sort((a, b) => {
      const aAlt = extractTrackVersionInfo(a.title).isAlternate ? 1 : 0;
      const bAlt = extractTrackVersionInfo(b.title).isAlternate ? 1 : 0;
      const diff = scoreTrackPriority(b) - scoreTrackPriority(a);
      if (Math.abs(diff) >= 500) return diff;
      if (aAlt !== bAlt) return aAlt - bAlt;
      if (diff !== 0) return diff;
      return (b.playCount || 0) - (a.playCount || 0);
    });
    output.push({
      groupKey,
      primary: sorted[0],
      alternates: sorted.slice(1),
    });
  }

  output.sort((a, b) => scoreTrackPriority(b.primary) - scoreTrackPriority(a.primary));
  return output;
}
