import type { ReviewInput } from "@/platform/google-business/replies-api";

export const AUTO_SYNC_FREQUENCIES = ["off", "every_6_hours", "daily"] as const;
export type AutoSyncFrequency = (typeof AUTO_SYNC_FREQUENCIES)[number];
export const AUTO_SYNC_DEFAULT: AutoSyncFrequency = "every_6_hours";

const HOUR_MS = 3_600_000;
const INTERVAL_MS: Record<Exclude<AutoSyncFrequency, "off">, number> = { every_6_hours: 6 * HOUR_MS, daily: 24 * HOUR_MS };
const CRON_SLACK_MS = 10 * 60_000;
const ALERT_LOOKBACK_MS = 24 * HOUR_MS;

export function readFrequency(raw: unknown): AutoSyncFrequency | null {
  return typeof raw === "string" && (AUTO_SYNC_FREQUENCIES as readonly string[]).includes(raw) ? (raw as AutoSyncFrequency) : null;
}

export function storedFrequency(raw: unknown): AutoSyncFrequency {
  return readFrequency(raw) ?? AUTO_SYNC_DEFAULT;
}

export function autoSyncDue(frequency: AutoSyncFrequency, lastRunAt: Date | null, now: Date): boolean {
  if (frequency === "off") return false;
  if (!lastRunAt) return true;
  return now.getTime() - lastRunAt.getTime() >= INTERVAL_MS[frequency] - CRON_SLACK_MS;
}

export function autoSyncFreshMs(frequency: AutoSyncFrequency): number | undefined {
  return frequency === "off" ? undefined : INTERVAL_MS[frequency] - CRON_SLACK_MS;
}

export function nextAutoSyncAt(frequency: AutoSyncFrequency, lastRunAt: Date | null, now: Date): Date | null {
  if (frequency === "off") return null;
  if (!lastRunAt) return now;
  const next = new Date(lastRunAt.getTime() + INTERVAL_MS[frequency]);
  return next.getTime() < now.getTime() ? now : next;
}

export function lastSyncedAt(marks: ReadonlyMap<string, { lastSyncAt: Date | null }>, locations: readonly string[]): Date | null {
  let latest: Date | null = null;
  for (const location of locations) {
    const at = marks.get(location)?.lastSyncAt ?? null;
    if (at && (!latest || at.getTime() > latest.getTime())) latest = at;
  }
  return latest;
}

export function reviewsToAlert<T extends Pick<ReviewInput, "createdAt">>(created: readonly T[], previousSyncAt: Date | null): T[] {
  if (!previousSyncAt) return [];
  const since = previousSyncAt.getTime() - ALERT_LOOKBACK_MS;
  return created.filter((review) => {
    const written = Date.parse(review.createdAt);
    return Number.isFinite(written) && written >= since;
  });
}
