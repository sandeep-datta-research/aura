import type { ProviderId } from '../types/music';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 120;
const DEFAULT_TTL_MS = 3 * 60 * 1000;

const responseCache = new Map<string, CacheEntry<unknown>>();
const lastRequestAt = new Map<ProviderId, number>();

export function getCachedResult<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCachedResult<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function clearProviderCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

export async function runWithRateLimit<T>(
  provider: ProviderId,
  fn: () => Promise<T>,
  minIntervalMs = 220,
  signal?: AbortSignal,
): Promise<T> {
  const now = Date.now();
  const last = lastRequestAt.get(provider) ?? 0;
  const waitMs = Math.max(0, last + minIntervalMs - now);

  if (waitMs > 0) {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, waitMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  lastRequestAt.set(provider, Date.now());
  return fn();
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const forwardAbort = () => controller.abort();
  init.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener('abort', forwardAbort);
  }
}
