import "server-only";

const CONNECTION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

const entries = new Map<string, { expiresAt: number; value: unknown }>();

export function readCache<T>(key: string): T | undefined {
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    entries.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function writeCache(key: string, value: unknown, ttlMs = CONNECTION_CACHE_TTL_MS): void {
  if (entries.size >= MAX_ENTRIES) {
    const oldestKey = entries.keys().next().value;
    if (oldestKey !== undefined) entries.delete(oldestKey);
  }
  entries.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function clearCache(prefix: string): void {
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}
