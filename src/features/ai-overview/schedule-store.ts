import "server-only";

import { firstSlot, slotAfter } from "@/features/campaigns/model";
import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";

import type { VerifyResult } from "./check";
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
  history: ScheduleRun[];
};

export type CheckRequest = { buscas: string[]; motores: string[]; pais: string; chave: string; confirmedCost: number };
export type RunCheck = (accountId: string, profileId: string, request: CheckRequest) => Promise<VerifyResult | { ok: false; codigo: "sem_perfil" }>;

export type RunNowResult = { ok: true; result: Extract<VerifyResult, { ok: true }>; schedule: AiScheduleView } | { ok: false; codigo: string; custo?: number; saldo?: number };

type Row = NonNullable<Awaited<ReturnType<typeof db.aiVisibilitySchedule.findFirst>>>;

const HISTORY_ROWS = 600;
const liveCheck: RunCheck = (accountId, profileId, request) => verifyAccount(accountId, request, profileId);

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
    cost: aiScheduleCost(searches.length, engines.length, schedule.frequency),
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
  const row = current
    ? await db.aiVisibilitySchedule.update({ where: { id: current.id }, data: { ...data, nextAt } })
    : await db.aiVisibilitySchedule.create({ data: { accountId, profileId, ...data, nextAt, active: true } });
  return view(row);
}

export async function setAiScheduleActive(accountId: string, profileId: string, active: boolean, now = new Date()): Promise<AiScheduleView | null> {
  const current = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  if (!current) return null;
  const row = await db.aiVisibilitySchedule.update({ where: { id: current.id }, data: { active, ...(active && !current.active ? { nextAt: firstSlot(scheduleOf(current), now) } : {}) } });
  return view(row);
}

export async function deleteAiSchedule(accountId: string, profileId: string): Promise<boolean> {
  const removed = await db.aiVisibilitySchedule.deleteMany({ where: { accountId, profileId } });
  return removed.count === 1;
}

function statusOf(result: VerifyResult | { ok: false; codigo: "sem_perfil" }): string {
  if (result.ok) return result.falharam > 0 ? "partial" : "ok";
  if (result.codigo === "saldo") return "balance";
  if (result.codigo === "sem_perfil") return "no_profile";
  return "failed";
}

async function runOnce(row: Row, slotAt: Date, confirmedCost: number, check: RunCheck, now: Date) {
  const request: CheckRequest = { buscas: list(row.searchesJson), motores: list(row.enginesJson), pais: row.country, chave: scheduleRunKey(row.id, slotAt), confirmedCost };
  let result: VerifyResult | { ok: false; codigo: "sem_perfil" };
  try {
    result = await check(row.accountId, row.profileId, request);
  } catch (error) {
    await reportJobError("ai-visibility-schedules", error, { accountId: row.accountId });
    result = { ok: false, codigo: "api" };
  }
  await db.aiVisibilitySchedule.update({ where: { id: row.id }, data: { lastAt: now, lastStatus: statusOf(result), claimedAt: null } });
  return result;
}

export async function runAiScheduleNow(accountId: string, profileId: string, confirmedCost: number, now = new Date(), check: RunCheck = liveCheck): Promise<RunNowResult> {
  const row = await db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId } });
  if (!row) return { ok: false, codigo: "nao_achou" };
  const searches = list(row.searchesJson);
  const engines = list(row.enginesJson);
  const cost = aiScheduleCost(searches.length, engines.length, scheduleOf(row).frequency).perRun;
  if (confirmedCost !== cost) return { ok: false, codigo: "confirmar", custo: cost };
  const result = await runOnce(row, new Date(Math.floor(now.getTime() / 1000) * 1000), cost, check, now);
  if (!result.ok) return { ok: false, codigo: result.codigo, ...("custo" in result ? { custo: result.custo } : {}), ...("saldo" in result ? { saldo: result.saldo } : {}) };
  const schedule = await readAiSchedule(accountId, profileId);
  if (!schedule) return { ok: false, codigo: "nao_achou" };
  return { ok: true, result, schedule };
}

export type DueSummary = { due: number; ran: number; ok: number; balance: number; failed: number; stoppedBy: "empty" | "budget" | "max" };

export async function runDueAiSchedules(options: { now?: () => Date; clock?: () => number; check?: RunCheck; budgetMs?: number; max?: number } = {}): Promise<DueSummary> {
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? (() => Date.now());
  const check = options.check ?? liveCheck;
  const budgetMs = options.budgetMs ?? 50_000;
  const max = options.max ?? 20;
  const started = clock();
  const due = await db.aiVisibilitySchedule.findMany({ where: { active: true, nextAt: { lte: now() } }, orderBy: { nextAt: "asc" }, take: max });
  const summary: DueSummary = { due: due.length, ran: 0, ok: 0, balance: 0, failed: 0, stoppedBy: "empty" };
  for (const row of due) {
    if (clock() - started >= budgetMs) {
      summary.stoppedBy = "budget";
      break;
    }
    const at = now();
    const next = slotAfter(scheduleOf(row), row.nextAt, at);
    const claimed = await db.aiVisibilitySchedule.updateMany({ where: { id: row.id, active: true, nextAt: row.nextAt }, data: { nextAt: next, claimedAt: at } });
    if (claimed.count !== 1) continue;
    const searches = list(row.searchesJson);
    const engines = list(row.enginesJson);
    const cost = aiScheduleCost(searches.length, engines.length, scheduleOf(row).frequency).perRun;
    const result = await runOnce(row, row.nextAt, cost, check, at);
    summary.ran += 1;
    const status = statusOf(result);
    if (status === "ok" || status === "partial") summary.ok += 1;
    else if (status === "balance") summary.balance += 1;
    else summary.failed += 1;
  }
  if (summary.stoppedBy === "empty" && due.length >= max) summary.stoppedBy = "max";
  return summary;
}
