import { startOfDay } from "date-fns";

export interface CachedStreamRows<T> {
  live: T[];
  overflow: T[];
  older: T[];
}

export interface CachedHistoryEntry<T> {
  anchor: Date;
  periods: number;
  streams: Record<string, CachedStreamRows<T>>;
  truncated: boolean;
  savedAt: number;
}

const MAX_CACHED_ENTRIES = 20;
const MAX_CACHED_ROWS_PER_BUCKET = 500;

const cache = new Map<string, CachedHistoryEntry<unknown>>();

function cacheMapKey(uid: string, scopeKey: string) {
  return `${uid}\0${scopeKey}`;
}

function isSameLocalDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

export function getCachedHistory<T>(
  uid: string,
  scopeKey: string,
  now = new Date(),
): CachedHistoryEntry<T> | null {
  const key = cacheMapKey(uid, scopeKey);
  const entry = cache.get(key) as CachedHistoryEntry<T> | undefined;
  if (!entry) return null;
  if (!isSameLocalDay(entry.anchor, now)) {
    cache.delete(key);
    return null;
  }
  // Refresh LRU order.
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

export function setCachedHistory<T>(
  uid: string,
  scopeKey: string,
  entry: Omit<CachedHistoryEntry<T>, "savedAt">,
) {
  const key = cacheMapKey(uid, scopeKey);
  const trimmedStreams: Record<string, CachedStreamRows<T>> = {};
  for (const [streamKey, rows] of Object.entries(entry.streams)) {
    trimmedStreams[streamKey] = {
      live: rows.live.slice(0, MAX_CACHED_ROWS_PER_BUCKET),
      overflow: rows.overflow.slice(0, MAX_CACHED_ROWS_PER_BUCKET),
      older: rows.older.slice(0, MAX_CACHED_ROWS_PER_BUCKET),
    };
  }
  cache.delete(key);
  cache.set(key, {
    ...entry,
    streams: trimmedStreams,
    savedAt: Date.now(),
  });
  while (cache.size > MAX_CACHED_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function clearCachedHistory(uid?: string) {
  if (!uid) {
    cache.clear();
    return;
  }
  const prefix = `${uid}\0`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}
