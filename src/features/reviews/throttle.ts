export const SYNC_FRESH_MS = 10 * 60_000;
export const SYNC_LOCATIONS_PER_RUN = 20;
export const GOOGLE_GAP_MS = 250;
export const LOCATION_GAP_MS = 1_000;
const BACKOFF_FIRST_MS = 15 * 60_000;
const BACKOFF_MAX_MS = 6 * 60 * 60_000;

export type SyncMark = { lastSyncAt: Date | null; nextAllowedAt: Date | null };

export type SyncTarget = { location: string };

export function waitUntil(mark: SyncMark | undefined, force: boolean, freshMs: number = SYNC_FRESH_MS): Date | null {
  if (!mark) return null;
  const fresh = mark.lastSyncAt && !force ? new Date(mark.lastSyncAt.getTime() + freshMs) : null;
  const blocked = mark.nextAllowedAt;
  if (fresh && blocked) return fresh > blocked ? fresh : blocked;
  return fresh ?? blocked;
}

export function dueLocations<T extends SyncTarget>(targets: readonly T[], marks: ReadonlyMap<string, SyncMark>, now: Date, options: { force?: boolean; limit?: number; freshMs?: number } = {}): { due: T[]; waiting: Array<T & { until: Date }> } {
  const limit = options.limit ?? SYNC_LOCATIONS_PER_RUN;
  const ready: T[] = [];
  const waiting: Array<T & { until: Date }> = [];
  for (const target of targets) {
    const until = waitUntil(marks.get(target.location), Boolean(options.force), options.freshMs);
    if (until && until.getTime() > now.getTime()) waiting.push({ ...target, until });
    else ready.push(target);
  }
  const age = (target: T) => marks.get(target.location)?.lastSyncAt?.getTime() ?? 0;
  const ordered = ready.slice().sort((a, b) => age(a) - age(b));
  for (const extra of ordered.slice(limit)) waiting.push({ ...extra, until: now });
  return { due: ordered.slice(0, limit), waiting };
}

export function backoffUntil(failures: number, now: Date): Date {
  const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.max(0, failures - 1));
  return new Date(now.getTime() + delay);
}

export type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };

export const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

export function pacer(clock: Clock = realClock, gapMs = GOOGLE_GAP_MS, locationGapMs = LOCATION_GAP_MS) {
  let lastAny = -Infinity;
  const lastByLocation = new Map<string, number>();
  let chain: Promise<void> = Promise.resolve();
  return {
    wait(location: string): Promise<void> {
      const turn = chain.then(async () => {
        const at = Math.max(lastAny + gapMs, (lastByLocation.get(location) ?? -Infinity) + locationGapMs);
        const delay = at - clock.now();
        if (delay > 0) await clock.sleep(delay);
        const stamp = clock.now();
        lastAny = stamp;
        lastByLocation.set(location, stamp);
      });
      chain = turn.catch(() => undefined);
      return turn;
    },
  };
}

export type Pacer = ReturnType<typeof pacer>;

let shared: Pacer | null = null;

export function sharedPacer(): Pacer {
  shared ??= pacer();
  return shared;
}
