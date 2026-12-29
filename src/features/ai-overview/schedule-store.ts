import "server-only";

import { firstSlot, slotAfter } from "@/features/campaigns/model";
import { hourlyRunBudgetMs } from "@/platform/cron/budget";
import { forEachLimited } from "@/platform/cron/pool";
import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";

import { aiGridCost, parseScheduleGrid, type ScheduleGrid } from "@/features/ai-grid/model";
import { runAccountAiGrid, type AccountAiGridResult } from "@/features/ai-grid/store";

import { runCost, type VerifyResult } from "./check";
import { AI_ENGINES, isAiCountry, type AiCountry, type MotorIa } from "./read";
import { aiScheduleCost, isAiFrequency, scheduleHistory, scheduleRunKey, type AiFrequency, type AiScheduleInput, type ScheduleRun } from "./schedule-model";
import { verifyAccount } from "./store";

export type AiScheduleView = {
  id: string;
  profileId: string;
  profileName: string;
  searches: string[];
  engines: MotorIa[];
  country: AiCountry;
  schedule: { frequency: AiFrequency; weekday: number; hour: number; timeZone: string };
  active: boolean;
  nextAt: Date;
  lastAt: Date | null;
  lastStatus: string | null;
  cost: { perRun: number; perMonth: number };
  grid: ScheduleGrid | null;
  history: ScheduleRun[];
};

type CheckRequest = { searches: string[]; engines: string[]; country: string; key: string; confirmedCost: number };
export type RunCheck = (accountId: string, profileId: string, request: CheckRequest) => Promise<VerifyResult | { ok: false; codigo: "sem_perfil" }>;

export type RunGrid = (accountId: string, profileId: string, grid: ScheduleGrid, country: string, key: string, scheduleId: string) => Promise<AccountAiGridResult>;

export type RunNowResult = { ok: true; result: Extract<VerifyResult, { ok: true }>; schedule: AiScheduleView } | { ok: false; code: string; cost?: number; balance?: number };

type Row = NonNullable<Awaited<ReturnType<typeof db.aiVisibilitySchedule.findFirst>>>;

const HISTORY_ROWS = 600;
const liveCheck: RunCheck = (accountId, profileId, request) => verifyAccount(accountId, request, profileId);
const liveGrid: RunGrid = (accountId, profileId, grid, country, key, scheduleId) =>
  runAccountAiGrid(accountId, { prompt: grid.prompt, engines: grid.engines, size: grid.size, spacing: grid.spacing, country, key, confirmedCost: aiGridCost(grid.size, grid.engines) }, profileId, scheduleId);

function gridCost(grid: ScheduleGrid | null): number {
  return grid ? aiGridCost(grid.size, grid.engines) : 0;
}

function list(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function scheduleOf(row: Row) {
  return { frequency: isAiFrequency(row.frequency) ? row.frequency : "weekly", weekday: row.weekday, hour: row.hour, timeZone: row.timeZone } as const;
}

async function view(row: Row): Promise<AiScheduleView> {
  const searches = list(row.searchesJson);
  const engines = AI_ENGINES.filter((m) => list(row.enginesJson).includes(m));
  const schedule = scheduleOf(row);
  const grid = parseScheduleGrid(row.gridJson);
  const [profile, checks] = await Promise.all([
    db.googleProfile.findFirst({ where: { id: row.profileId, accountId: row.accountId }, select: { name: true } }),
    db.aiOverviewCheck.findMany({ where: { accountId: row.accountId, profileId: row.profileId, round: { startsWith: `${row.profileId}:sched-` } }, orderBy: { doneAt: "desc" }, take: HISTORY_ROWS, select: { round: true, doneAt: true, status: true, cited: true } }),
  ]);
  return {
    id: row.id,
    profileId: row.profileId,
    profileName: profile?.name ?? "",
    searches,
    engines,
    country: isAiCountry(row.country) ? row.country : "US",
    schedule,
    active: row.active,
    nextAt: row.nextAt,
    lastAt: row.lastAt,
    lastStatus: row.lastStatus,
    cost: aiScheduleCost(searches.length, engines, schedule.frequency, gridCost(grid)),
    grid,
    history: scheduleHistory(checks),
  };
}

export async function readAiSchedule(accountId: string, profileId: string): Promise<AiScheduleView | null> {
  const row = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  return row ? view(row) : null;
}

export async function listAiSchedules(accountId: string, profileId?: string): Promise<AiScheduleView[]> {
  const rows = await db.aiVisibilitySchedule.findMany({ where: { accountId, ...(profileId ? { profileId } : {}) }, orderBy: { createdAt: "asc" } });
  return Promise.all(rows.map(view));
}

export async function saveAiSchedule(accountId: string, profileId: string, input: AiScheduleInput, now = new Date()): Promise<AiScheduleView> {
  const current = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  const s = input.schedule;
  const timing = !current || current.frequency !== s.frequency || current.weekday !== s.weekday || current.hour !== s.hour || current.timeZone !== s.timeZone;
  const data = { searchesJson: JSON.stringify(input.searches), enginesJson: JSON.stringify(input.engines), country: input.country, frequency: s.frequency, weekday: s.weekday, hour: s.hour, timeZone: s.timeZone };
  const nextAt = timing || !current ? firstSlot(s, now) : current.nextAt;
  const row = await db.aiVisibilitySchedule.upsert({
    where: { accountId_profileId: { accountId, profileId } },
    create: { accountId, profileId, ...data, nextAt, active: true },
    update: { ...data, nextAt },
  });
  return view(row);
}

export async function setAiScheduleActive(accountId: string, profileId: string, active: boolean, now = new Date()): Promise<AiScheduleView | null> {
  const current = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  if (!current) return null;
  const row = await db.aiVisibilitySchedule.update({ where: { id: current.id }, data: { active, ...(active && !current.active ? { nextAt: firstSlot(scheduleOf(current), now) } : {}) } });
  return view(row);
}

export async function setAiScheduleGrid(accountId: string, profileId: string, grid: ScheduleGrid | null): Promise<AiScheduleView | null> {
  const current = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  if (!current) return null;
  const row = await db.aiVisibilitySchedule.update({ where: { id: current.id }, data: { gridJson: grid ? JSON.stringify(grid) : null } });
  return view(row);
}

export async function deleteAiSchedule(accountId: string, profileId: string): Promise<boolean> {
  const removed = await db.aiVisibilitySchedule.deleteMany({ where: { accountId, profileId } });
  return removed.count === 1;
}

function statusOf(result: VerifyResult | { ok: false; codigo: "sem_perfil" }): string {
  if (result.ok) return result.failed > 0 ? "partial" : "ok";
  if (result.codigo === "saldo") return "balance";
  if (result.codigo === "sem_perfil") return "no_profile";
  return "failed";
}

function rowEngines(row: Row): MotorIa[] {
  return AI_ENGINES.filter((m) => list(row.enginesJson).includes(m));
}

function rowCost(row: Row): number {
  return aiScheduleCost(list(row.searchesJson).length, rowEngines(row), scheduleOf(row).frequency, gridCost(parseScheduleGrid(row.gridJson))).perRun;
}

async function runOnce(row: Row, slotAt: Date, check: RunCheck, runGrid: RunGrid) {
  const key = scheduleRunKey(row.id, slotAt);
  const searches = list(row.searchesJson);
  const request: CheckRequest = { searches, engines: list(row.enginesJson), country: row.country, key, confirmedCost: runCost(searches.length, rowEngines(row)) };
  let result: VerifyResult | { ok: false; codigo: "sem_perfil" };
  try {
    result = await check(row.accountId, row.profileId, request);
  } catch (error) {
    await reportJobError("ai-visibility-schedules", error, { accountId: row.accountId });
    result = { ok: false, codigo: "api" };
  }
  const grid = parseScheduleGrid(row.gridJson);
  if (grid) {
    try {
      await runGrid(row.accountId, row.profileId, grid, row.country, `${key}-g`, row.id);
    } catch (error) {
      await reportJobError("ai-visibility-schedules", error, { accountId: row.accountId });
    }
  }
  return result;
}

export async function runAiScheduleNow(accountId: string, profileId: string, confirmedCost: number, now = new Date(), check: RunCheck = liveCheck, runGrid: RunGrid = liveGrid): Promise<RunNowResult> {
  const row = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  if (!row) return { ok: false, code: "nao_achou" };
  const cost = rowCost(row);
  if (confirmedCost !== cost) return { ok: false, code: "confirmar", cost };
  const result = await runOnce(row, new Date(Math.floor(now.getTime() / 1000) * 1000), check, runGrid);
  await db.aiVisibilitySchedule.updateMany({ where: { id: row.id }, data: { lastAt: now, lastStatus: statusOf(result) } });
  if (!result.ok) return { ok: false, code: result.codigo, ...("cost" in result ? { cost: result.cost } : {}), ...("balance" in result ? { balance: result.balance } : {}) };
  const schedule = await readAiSchedule(accountId, profileId);
  if (!schedule) return { ok: false, code: "nao_achou" };
  return { ok: true, result, schedule };
}

const CHECKS_PER_CALL = 400;
const CHECKS_AT_ONCE = 3;
const CHECK_LEASE_MS = 30 * 60_000;
const unclaimed = (now: Date) => ({ OR: [{ claimedAt: null }, { claimedAt: { lte: new Date(now.getTime() - CHECK_LEASE_MS) } }] });

async function finishDue(row: Row, claimedAt: Date, nextAt: Date, lastStatus: string): Promise<void> {
  await db.aiVisibilitySchedule.updateMany({ where: { id: row.id, claimedAt, nextAt: row.nextAt }, data: { nextAt } });
  await db.aiVisibilitySchedule.updateMany({ where: { id: row.id, claimedAt }, data: { lastAt: claimedAt, lastStatus, claimedAt: null } });
}

export type DueSummary = { due: number; ran: number; ok: number; balance: number; failed: number; stoppedBy: "empty" | "budget" | "max" };

export async function runDueAiSchedules(options: { now?: () => Date; clock?: () => number; check?: RunCheck; grid?: RunGrid; budgetMs?: number; max?: number } = {}): Promise<DueSummary> {
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? (() => Date.now());
  const check = options.check ?? liveCheck;
  const runGrid = options.grid ?? liveGrid;
  const budgetMs = options.budgetMs ?? hourlyRunBudgetMs();
  const max = options.max ?? CHECKS_PER_CALL;
  const started = clock();
  const from = now();
  const due = await db.aiVisibilitySchedule.findMany({ where: { active: true, nextAt: { lte: from }, ...unclaimed(from) }, orderBy: { nextAt: "asc" }, take: max });
  const summary: DueSummary = { due: due.length, ran: 0, ok: 0, balance: 0, failed: 0, stoppedBy: "empty" };
  await forEachLimited(due, CHECKS_AT_ONCE, async (row) => {
    if (clock() - started >= budgetMs) {
      summary.stoppedBy = "budget";
      return;
    }
    const at = now();
    const claimed = await db.aiVisibilitySchedule.updateMany({ where: { id: row.id, active: true, nextAt: row.nextAt, ...unclaimed(at) }, data: { claimedAt: at } });
    if (claimed.count !== 1) return;
    const status = statusOf(await runOnce(row, row.nextAt, check, runGrid));
    await finishDue(row, at, slotAfter(scheduleOf(row), row.nextAt, at), status);
    summary.ran += 1;
    if (status === "ok" || status === "partial") summary.ok += 1;
    else if (status === "balance") summary.balance += 1;
    else summary.failed += 1;
  });
  if (summary.stoppedBy === "empty" && due.length >= max) summary.stoppedBy = "max";
  return summary;
}
