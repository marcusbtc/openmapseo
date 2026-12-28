import type { GridMetrics } from "@/features/grid/metrics";
import { forEachLimited } from "@/platform/cron/pool";

const KINDS = ["grade", "saude"] as const;
export type TrackingKind = (typeof KINDS)[number];

const FREQUENCIES = ["semanal", "mensal"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export type FrequencyChoice = Frequency | "desligado";

const PER_RUN_LIMIT = 20;

export const RETRY_WAIT_MS = 24 * 60 * 60_000;

const DAY_MS = 24 * 60 * 60_000;

export function isKind(v: unknown): v is TrackingKind {
  return typeof v === "string" && (KINDS as readonly string[]).includes(v);
}

export function isFrequency(v: unknown): v is Frequency {
  return typeof v === "string" && (FREQUENCIES as readonly string[]).includes(v);
}

export function readChoice(v: unknown): FrequencyChoice | null {
  if (v === "desligado") return v;
  return isFrequency(v) ? v : null;
}

function onDay(from: Date, monthsLater: number, day: number): Date {
  const year = from.getUTCFullYear();
  const month = from.getUTCMonth() + monthsLater;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay), from.getUTCHours(), from.getUTCMinutes(), from.getUTCSeconds(), from.getUTCMilliseconds()));
}

export function addPeriod(from: Date, frequency: Frequency, day = from.getUTCDate()): Date {
  if (frequency === "semanal") return new Date(from.getTime() + 7 * DAY_MS);
  const sameMonth = onDay(from, 0, day);
  return sameMonth.getTime() > from.getTime() ? sameMonth : onDay(from, 1, day);
}

export function nextAfter(marked: Date, frequency: Frequency, now: Date, day = marked.getUTCDate()): Date {
  let next = addPeriod(marked, frequency, day);
  for (let i = 0; next.getTime() <= now.getTime() && i < 1_000; i += 1) next = addPeriod(next, frequency, day);
  return next;
}

export function runKey(id: string, marked: Date): string {
  const clean = id.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  return `ag-${clean}-${marked.getTime().toString(36)}`;
}

export function runsPerMonth(frequency: Frequency): number {
  return frequency === "semanal" ? 4 : 1;
}

export type Scheduled = {
  id: string;
  accountId: string;
  profileId: string;
  type: TrackingKind;
  frequency: Frequency;
  keyword: string;
  size: number;
  day: number | null;
  nextAt: Date;
};

export type RunResult = { ok: true } | { ok: false; code: string; retry: boolean };

export type ScheduleDeps = {
  now: () => Date;
  overdue: (now: Date, limit: number) => Promise<Scheduled[]>;
  claim: (item: Scheduled, now: Date) => Promise<boolean>;
  run: (item: Scheduled, key: string) => Promise<RunResult>;
  finish: (item: Scheduled, entry: { at: Date; status: string; day: number; nextAt: Date }) => Promise<void>;
};

export type RunSummary = { overdue: number; ran: number; ok: number; failures: Array<{ id: string; codigo: string }> };

export async function runDue(deps: ScheduleDeps, limit = PER_RUN_LIMIT, concurrency = 1): Promise<RunSummary> {
  const now = deps.now();
  const list = await deps.overdue(now, limit);
  const summary: RunSummary = { overdue: list.length, ran: 0, ok: 0, failures: [] };
  await forEachLimited(list, concurrency, async (item) => {
    const day = item.day ?? item.nextAt.getUTCDate();
    const next = nextAfter(item.nextAt, item.frequency, now, day);
    if (!(await deps.claim(item, now))) return;
    summary.ran += 1;
    let result: RunResult;
    try {
      result = await deps.run(item, runKey(item.id, item.nextAt));
    } catch {
      result = { ok: false, code: "erro", retry: true };
    }
    if (result.ok) {
      summary.ok += 1;
      await deps.finish(item, { at: now, status: "ok", day, nextAt: next });
      return;
    }
    summary.failures.push({ id: item.id, codigo: result.code });
    const attempt = new Date(now.getTime() + RETRY_WAIT_MS);
    const before = result.retry && attempt.getTime() < next.getTime();
    await deps.finish(item, { at: now, status: result.code, day, nextAt: before ? attempt : next });
  });
  return summary;
}

export type GridHistoryPoint = {
  metrics?: GridMetrics;
  readAt: Date;
  source: string;
  size: number;
  average: number;
  nearAverage: number;
  inTop3: number;
  inTop20: number;
  total: number;
  shape?: string;
};

export type GridChange = {
  nearbyAverage: number;
  inTop3: number;
};

export function gridChange(points: readonly GridHistoryPoint[]): GridChange | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const first = points.find((p) => p.size === last.size && p.shape === last.shape);
  if (!first || first === last) return null;
  return { nearbyAverage: first.nearAverage - last.nearAverage, inTop3: last.inTop3 - first.inTop3 };
}
