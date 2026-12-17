import {
  gridCost,
  gridListCost,
  gridRegularCost,
  gridShape,
  shapeCells,
  shapeKey,
  spacingKm,
  storedLevel,
  storedSpacing,
  gridLevel,
  type GridLevel,
  type GridShape,
  type PinOffset,
  type SpacingMeters,
} from "@/features/grid/model";

import { readCenterInput } from "@/features/grid/grid-center";
import type { GridMetrics } from "@/features/grid/metrics";
import type { Center } from "@/features/grid/lattice";

import { KEYWORDS_MAX, KEYWORDS_MIN, readKeywords } from "./keywords";

export const CAMPAIGN_FREQUENCIES = ["weekly", "biweekly", "monthly"] as const;

export type CampaignFrequency = (typeof CAMPAIGN_FREQUENCIES)[number];

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

export type WeekdayName = (typeof WEEKDAYS)[number];

export { cleanKeyword, KEYWORD_LENGTH_MAX, KEYWORDS_MAX, KEYWORDS_MIN, readKeywords } from "./keywords";

export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

export const DEFAULT_HOUR = 9;

export const DEFAULT_WEEKDAY = 1;

export const RUN_STATUSES = ["pending", "running", "done", "skipped_balance", "failed", "cancelled"] as const;

export type RunStatus = (typeof RUN_STATUSES)[number];

export const OPEN_STATUSES: readonly RunStatus[] = ["pending", "running"];

export const CAMPAIGN_STATUSES = ["waiting", "running", "ok", "partial", "balance", "failed"] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

const DAY_MS = 24 * 60 * 60_000;

const RUNS_PER_MONTH: Record<CampaignFrequency, number> = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1 };

export function isFrequency(raw: unknown): raw is CampaignFrequency {
  return typeof raw === "string" && (CAMPAIGN_FREQUENCIES as readonly string[]).includes(raw);
}

export function runsPerMonth(frequency: CampaignFrequency): number {
  return RUNS_PER_MONTH[frequency];
}

export function storedKeywords(raw: string): string[] {
  try {
    return readKeywords(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function isTimeZone(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw || raw.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: raw });
    return true;
  } catch {
    return false;
  }
}

export type CampaignSchedule = { frequency: CampaignFrequency; weekday: number; hour: number; timeZone: string };

export type CampaignShape = { size: number; spacing: SpacingMeters; pins: PinOffset[] | null; level: GridLevel };

export type CampaignInput = {
  keywords: string[];
  shape: CampaignShape;
  schedule: CampaignSchedule;
  language: string;
  center?: Center | null;
};

export type CampaignInputError = "keywords" | "too_many_keywords" | "shape" | "level" | "frequency" | "weekday" | "hour" | "time_zone" | "language" | "center";

export function readShape(input: { size?: unknown; pins?: unknown; spacingKm?: unknown; level?: unknown }): CampaignShape | CampaignInputError {
  const shape = gridShape({ size: input.size, pins: input.pins, spacingKm: input.spacingKm });
  if (!shape) return "shape";
  const level = gridLevel(input.level);
  if (!level) return "level";
  return { size: shape.size, spacing: shape.spacing, pins: shape.pins, level };
}

export function readSchedule(input: { frequency?: unknown; weekday?: unknown; hour?: unknown; timeZone?: unknown }): CampaignSchedule | CampaignInputError {
  if (!isFrequency(input.frequency)) return "frequency";
  const weekday = typeof input.weekday === "string" ? WEEKDAYS.indexOf(input.weekday as WeekdayName) : input.weekday;
  if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return "weekday";
  if (typeof input.hour !== "number" || !Number.isInteger(input.hour) || input.hour < 0 || input.hour > 23) return "hour";
  const timeZone = input.timeZone === undefined || input.timeZone === null || input.timeZone === "" ? DEFAULT_TIME_ZONE : input.timeZone;
  if (!isTimeZone(timeZone)) return "time_zone";
  return { frequency: input.frequency, weekday, hour: input.hour, timeZone };
}

export function readLanguage(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return "pt";
  return typeof raw === "string" && /^[a-z]{2}$/.test(raw) ? raw : null;
}

export function readCampaignInput(input: {
  keywords?: unknown;
  size?: unknown;
  pins?: unknown;
  spacingKm?: unknown;
  level?: unknown;
  frequency?: unknown;
  weekday?: unknown;
  hour?: unknown;
  timeZone?: unknown;
  language?: unknown;
  center?: unknown;
}): CampaignInput | CampaignInputError {
  const keywords = readKeywords(input.keywords);
  if (keywords.length < KEYWORDS_MIN) return "keywords";
  if (keywords.length > KEYWORDS_MAX) return "too_many_keywords";
  const shape = readShape(input);
  if (typeof shape === "string") return shape;
  const schedule = readSchedule(input);
  if (typeof schedule === "string") return schedule;
  const language = readLanguage(input.language);
  if (!language) return "language";
  const center = readCenterInput(input.center);
  if (center === "invalid") return "center";
  return { keywords, shape, schedule, language, center };
}

export function pinCount(shape: Pick<CampaignShape, "size" | "pins">): number {
  return shapeCells({ size: shape.size as GridShape["size"], pins: shape.pins }).length;
}

export type CampaignCost = { perGrid: number; perRun: number; perMonth: number; regularPerRun: number; listPerRun: number; pins: number; grids: number };

export function campaignCost(shape: Pick<CampaignShape, "size" | "pins" | "level">, keywordCount: number, frequency: CampaignFrequency): CampaignCost {
  const pins = pinCount(shape);
  const perGrid = gridCost(shape.level, pins);
  const perRun = perGrid * keywordCount;
  return {
    perGrid,
    perRun,
    perMonth: Math.ceil(perRun * runsPerMonth(frequency)),
    regularPerRun: gridRegularCost(shape.level, pins) * keywordCount,
    listPerRun: gridListCost(shape.level, pins) * keywordCount,
    pins,
    grids: keywordCount,
  };
}

export function campaignShapeKey(shape: Pick<CampaignShape, "size" | "pins" | "spacing">): string {
  return shapeKey(shape.size, shape.pins, shape.spacing);
}

export function shapeFromRow(row: { size: number; spacingMeters: number; pinsJson: string | null; level: string }): CampaignShape {
  let pins: PinOffset[] | null = null;
  if (row.pinsJson) {
    try {
      const shape = gridShape({ size: row.size, pins: JSON.parse(row.pinsJson), spacingKm: spacingKm(storedSpacing(row.spacingMeters)) });
      pins = shape?.pins ?? null;
    } catch {
      pins = null;
    }
  }
  return { size: row.size, spacing: storedSpacing(row.spacingMeters), pins, level: storedLevel(row.level) };
}

type Zoned = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone);
  if (!found) {
    found = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    formatters.set(timeZone, found);
  }
  return found;
}

export function zonedParts(date: Date, timeZone: string): Zoned {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(date).map((part) => [part.type, part.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) % 24, minute: Number(parts.minute), second: Number(parts.second) };
}

export function zonedTime(year: number, month: number, day: number, hour: number, timeZone: string): Date {
  const wanted = Date.UTC(year, month - 1, day, hour);
  let guess = wanted;
  for (let i = 0; i < 3; i += 1) {
    const seen = zonedParts(new Date(guess), timeZone);
    const shown = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second);
    const drift = shown - wanted;
    if (drift === 0) break;
    guess -= drift;
  }
  return new Date(guess);
}

export function zonedWeekday(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

function calendarDay(year: number, month: number, day: number): { year: number; month: number; day: number; weekday: number } {
  const date = new Date(Date.UTC(year, month - 1, day));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), weekday: date.getUTCDay() };
}

export function weeklyAfter(after: Date, schedule: Pick<CampaignSchedule, "weekday" | "hour" | "timeZone">): Date {
  const local = zonedParts(after, schedule.timeZone);
  for (let offset = 0; offset <= 8; offset += 1) {
    const day = calendarDay(local.year, local.month, local.day + offset);
    if (day.weekday !== schedule.weekday) continue;
    const candidate = zonedTime(day.year, day.month, day.day, schedule.hour, schedule.timeZone);
    if (candidate.getTime() > after.getTime()) return candidate;
  }
  return new Date(after.getTime() + 7 * DAY_MS);
}

export function monthlyAfter(after: Date, schedule: Pick<CampaignSchedule, "weekday" | "hour" | "timeZone">): Date {
  const local = zonedParts(after, schedule.timeZone);
  for (let offset = 0; offset <= 2; offset += 1) {
    const first = calendarDay(local.year, local.month + offset, 1);
    const day = 1 + ((schedule.weekday - first.weekday + 7) % 7);
    const candidate = zonedTime(first.year, first.month, day, schedule.hour, schedule.timeZone);
    if (candidate.getTime() > after.getTime()) return candidate;
  }
  return new Date(after.getTime() + 31 * DAY_MS);
}

export function firstSlot(schedule: CampaignSchedule, now: Date): Date {
  return schedule.frequency === "monthly" ? monthlyAfter(now, schedule) : weeklyAfter(now, schedule);
}

export function slotAfter(schedule: CampaignSchedule, previous: Date, now: Date): Date {
  const step = (from: Date) => {
    if (schedule.frequency === "weekly") return weeklyAfter(from, schedule);
    if (schedule.frequency === "biweekly") return weeklyAfter(new Date(from.getTime() + 7 * DAY_MS), schedule);
    return monthlyAfter(from, schedule);
  };
  let next = step(previous);
  for (let i = 0; next.getTime() <= now.getTime() && i < 1_000; i += 1) next = step(next);
  return next;
}

export function fairOrder<T extends { accountId: string }>(items: readonly T[]): T[] {
  const queues = new Map<string, T[]>();
  for (const item of items) {
    const queue = queues.get(item.accountId);
    if (queue) queue.push(item);
    else queues.set(item.accountId, [item]);
  }
  const ordered: T[] = [];
  const lanes = [...queues.values()];
  for (let round = 0; ordered.length < items.length; round += 1) {
    for (const lane of lanes) if (round < lane.length) ordered.push(lane[round]!);
  }
  return ordered;
}

export const ATTEMPTS_MAX = 5;

const BACKOFF_BASE_MS = 15 * 60_000;

const BACKOFF_MAX_MS = 6 * 60 * 60_000;

export function retryDelayMs(attempts: number): number {
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1));
}

export type GridOutcome =
  | { ok: true; id: string; charged: number }
  | { ok: false; codigo: string };

export const SOURCE_ERRORS = new Set(["api", "sem_acesso", "em_andamento"]);

export const BALANCE_ERRORS = new Set(["saldo"]);

export type RunDecision =
  | { status: "done"; gridReadingId: string; credits: number }
  | { status: "skipped_balance"; error: string }
  | { status: "pending"; error: string; readyAt: Date }
  | { status: "failed"; error: string };

export function decideRun(outcome: GridOutcome, attempts: number, now: Date): RunDecision {
  if (outcome.ok) return { status: "done", gridReadingId: outcome.id, credits: outcome.charged };
  if (BALANCE_ERRORS.has(outcome.codigo)) return { status: "skipped_balance", error: outcome.codigo };
  if (SOURCE_ERRORS.has(outcome.codigo) && attempts < ATTEMPTS_MAX) return { status: "pending", error: outcome.codigo, readyAt: new Date(now.getTime() + retryDelayMs(attempts)) };
  return { status: "failed", error: outcome.codigo };
}

export type RunRow = { status: string; credits: number; average: number | null; inTop3: number | null; total: number | null; finishedAt: Date | null; metrics?: GridMetrics | null };

export type CampaignSummary = {
  slotAt: string;
  grids: number;
  done: number;
  open: number;
  skipped: number;
  failed: number;
  credits: number;
  average: number | null;
  top3Percent: number | null;
  depth: number | null;
  arp: number | null;
  atrp: number | null;
  solv: number | null;
};

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

function runMetrics(rows: readonly RunRow[]): Pick<CampaignSummary, "depth" | "arp" | "atrp" | "solv"> {
  const measured = rows.flatMap((row) => (row.status === "done" && row.metrics && row.metrics.total > 0 ? [row.metrics] : []));
  const total = measured.reduce((sum, m) => sum + m.total, 0);
  if (!total) return { depth: null, arp: null, atrp: null, solv: null };
  const found = measured.reduce((sum, m) => sum + m.found, 0);
  const foundSum = measured.reduce((sum, m) => sum + (m.arp ?? 0) * m.found, 0);
  return {
    depth: Math.max(...measured.map((m) => m.depth)),
    arp: found ? oneDecimal(foundSum / found) : null,
    atrp: oneDecimal(measured.reduce((sum, m) => sum + m.atrp * m.total, 0) / total),
    solv: Math.round((measured.reduce((sum, m) => sum + m.inTop3, 0) / total) * 100),
  };
}

export function summarizeSlot(slotAt: Date, rows: readonly RunRow[]): { status: CampaignStatus; summary: CampaignSummary; finishedAt: Date | null } {
  const done = rows.filter((row) => row.status === "done");
  const open = rows.filter((row) => (OPEN_STATUSES as readonly string[]).includes(row.status)).length;
  const skipped = rows.filter((row) => row.status === "skipped_balance").length;
  const failed = rows.filter((row) => row.status === "failed").length;
  const measured = done.filter((row) => row.average !== null && row.total !== null && row.total > 0);
  const pins = measured.reduce((sum, row) => sum + row.total!, 0);
  const average = pins ? measured.reduce((sum, row) => sum + row.average! * row.total!, 0) / pins : null;
  const top3 = pins ? Math.round((measured.reduce((sum, row) => sum + (row.inTop3 ?? 0), 0) / pins) * 100) : null;
  const status: CampaignStatus = open ? "running" : done.length === rows.length && rows.length > 0 ? "ok" : skipped && !done.length ? "balance" : done.length ? "partial" : "failed";
  const finishedAt = rows.reduce<Date | null>((latest, row) => (row.finishedAt && (!latest || row.finishedAt > latest) ? row.finishedAt : latest), null);
  return {
    status,
    finishedAt,
    summary: {
      slotAt: slotAt.toISOString(),
      grids: rows.length,
      done: done.length,
      open,
      skipped,
      failed,
      credits: rows.reduce((sum, row) => sum + row.credits, 0),
      average: average === null ? null : Math.round(average * 10) / 10,
      top3Percent: top3,
      ...runMetrics(rows),
    },
  };
}

export function readSummary(raw: string | null): CampaignSummary | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CampaignSummary>;
    if (typeof value.slotAt !== "string" || typeof value.grids !== "number") return null;
    return {
      slotAt: value.slotAt,
      grids: value.grids,
      done: Number(value.done ?? 0),
      open: Number(value.open ?? 0),
      skipped: Number(value.skipped ?? 0),
      failed: Number(value.failed ?? 0),
      credits: Number(value.credits ?? 0),
      average: typeof value.average === "number" ? value.average : null,
      top3Percent: typeof value.top3Percent === "number" ? value.top3Percent : null,
      depth: typeof value.depth === "number" ? value.depth : null,
      arp: typeof value.arp === "number" ? value.arp : null,
      atrp: typeof value.atrp === "number" ? value.atrp : null,
      solv: typeof value.solv === "number" ? value.solv : null,
    };
  } catch {
    return null;
  }
}

export function runKey(runId: string, attempt: number): string {
  return `cr${runId.replace(/[^A-Za-z0-9]/g, "").slice(0, 48)}a${attempt}`;
}

export function campaignStatus(raw: string | null): CampaignStatus {
  return (CAMPAIGN_STATUSES as readonly string[]).includes(raw ?? "") ? (raw as CampaignStatus) : "waiting";
}
