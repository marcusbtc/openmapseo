import "server-only";

const buckets = new Map<string, Map<string, { count: number; resetAt: number }>>();

export function limitExceeded(
  bucket: string,
  key: string | null | undefined,
  max: number,
  windowMs: number,
): boolean {
  if (!key) return false;
  let map = buckets.get(bucket);
  if (!map) {
    map = new Map();
    buckets.set(bucket, map);
  }
  const now = Date.now();
  const current = map.get(key);
  if (current && now < current.resetAt) {
    if (current.count >= max) return true;
    current.count++;
  } else {
    map.set(key, { count: 1, resetAt: now + windowMs });
  }
  if (map.size > 2000) {
    for (const [k, v] of map) if (now > v.resetAt) map.delete(k);
  }
  return false;
}

export function usedInWindow(bucket: string, key: string | null | undefined): number {
  const current = key ? buckets.get(bucket)?.get(key) : undefined;
  return current && Date.now() < current.resetAt ? current.count : 0;
}

export function secondsUntilReset(bucket: string, key: string | null | undefined): number | null {
  const current = key ? buckets.get(bucket)?.get(key) : undefined;
  if (!current) return null;
  return Math.max(1, Math.ceil((current.resetAt - Date.now()) / 1000));
}
