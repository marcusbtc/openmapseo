import "server-only";

import { alertCampaignBalance, alertRankDrop } from "@/features/alerts/service";
import type { RankReading } from "@/features/alerts/rules";
import { readBalance } from "@/features/gbp/balance";
import { runProfileGrid, storeDeps as gridStoreDeps } from "@/features/grid/store";
import { storedGridCenter } from "@/features/grid/grid-center";
import { spacingKm, storedLevel, type Center, type PinOffset } from "@/features/grid/model";
import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";

import { decideRun, fairOrder, OPEN_STATUSES, runKey, shapeFromRow, SOURCE_ERRORS, storedKeywords, type GridOutcome } from "./model";
import { announceRunFinished } from "./run-finished";
import { adoptLegacySchedules, openSlot, refreshSummary, type CampaignRow } from "./store";

type GridRunRequest = {
  accountId: string;
  profileId: string;
  keyword: string;
  size: number;
  pins: PinOffset[] | null;
  spacingKm: number;
  center: Center | null;
  level: string;
  key: string;
  language: string;
};

type BalanceNotice = { campaignId: string; profileId: string; keywords: string[]; needed: number; balance: number; slotAt: Date };

export type SchedulerDeps = {
  now: () => Date;
  clock: () => number;
  runGrid: (request: GridRunRequest) => Promise<GridOutcome>;
  alertBalance: (accountId: string, notice: BalanceNotice) => Promise<void>;
  alertDrops: (accountId: string, profileId: string, readings: RankReading[]) => Promise<void>;
  runFinished?: (accountId: string, notice: RunFinishedNotice) => Promise<void>;
};

type RunFinishedNotice = { campaignId: string; profileId: string; slotAt: Date };

export type SchedulerOptions = { maxGrids: number; budgetMs: number; concurrency: number; campaignId?: string; dueLimit: number };

const ENDS_BEFORE_THE_NEXT_HOURLY_RUN_MS = 45 * 60_000;
const ENDS_BEFORE_VERCEL_STOPS_THE_REQUEST_MS = 50_000;

function schedulerDefaults(): SchedulerOptions {
  const budgetMs = process.env.VERCEL ? ENDS_BEFORE_VERCEL_STOPS_THE_REQUEST_MS : ENDS_BEFORE_THE_NEXT_HOURLY_RUN_MS;
  return { maxGrids: 400, budgetMs, concurrency: 4, dueLimit: 200 };
}

const LEASE_MS = 10 * 60_000;
const FORGOTTEN_AFTER_MS = 7 * 86_400_000;

export type SchedulerSummary = {
  adopted: number;
  slotsOpened: number;
  slotsSkipped: number;
  claimed: number;
  done: number;
  retrying: number;
  failed: number;
  skippedBalance: number;
  stoppedBy: "empty" | "max" | "budget" | "source";
  accounts: number;
};

type Claimed = NonNullable<Awaited<ReturnType<typeof claimRun>>>;

function reportFailure(error: unknown, accountId?: string): Promise<void> {
  return reportJobError("campaigns", error, { accountId });
}

export function liveDeps(): SchedulerDeps {
  return {
    now: () => new Date(),
    clock: () => Date.now(),
    async runGrid(request) {
      const result = await runProfileGrid(request.accountId, request.profileId, {
        palavra: request.keyword,
        tamanho: request.size,
        chave: request.key,
        idioma: request.language,
        level: request.level,
        pins: request.pins ?? undefined,
        spacingKm: request.spacingKm,
        center: request.center ?? undefined,
        trackingId: null,
      });
      return result.ok ? { ok: true, id: result.id, charged: result.charged } : { ok: false, codigo: result.codigo };
    },
    async alertBalance(accountId, notice) {
      await alertCampaignBalance(accountId, notice);
    },
    async alertDrops(accountId, profileId, readings) {
      await alertRankDrop(accountId, profileId, readings);
    },
    async runFinished(accountId, notice) {
      await announceRunFinished(accountId, notice);
    },
  };
}

async function noticeFor(row: CampaignRow, slotAt: Date, needed: number, balance: number): Promise<BalanceNotice> {
  return { campaignId: row.id, profileId: row.profileId, keywords: storedKeywords(row.keywordsJson), needed, balance, slotAt };
}

async function openDueSlots(deps: SchedulerDeps, limit: number, campaignId?: string): Promise<{ opened: number; skipped: number }> {
  const now = deps.now();
  const due = await db.gridCampaign.findMany({ where: { active: true, nextAt: { lte: now }, ...(campaignId ? { id: campaignId } : {}) }, orderBy: { nextAt: "asc" }, take: limit });
  let opened = 0;
  let skipped = 0;
  for (const row of due) {
    const profile = await db.googleProfile.findFirst({ where: { id: row.profileId, accountId: row.accountId, active: true }, select: { id: true } });
    let result;
    try {
      result = await openSlot(row, row.nextAt, now, { advance: true, shortBalance: "skip" });
    } catch (error) {
      await reportFailure(error, row.accountId);
      continue;
    }
    if (result.ok) {
      opened += 1;
      if (!profile) await db.gridCampaignRun.updateMany({ where: { campaignId: row.id, slotAt: result.slotAt, status: "pending" }, data: { status: "failed", error: "sem_perfil", finishedAt: now, quotedCredits: 0 } });
      if (!profile) await refreshSummary(row.id, result.slotAt);
      continue;
    }
    if (result.code === "saldo") {
      skipped += 1;
      await refreshSummary(row.id, result.slotAt);
      await deps.alertBalance(row.accountId, await noticeFor(row, result.slotAt, result.requested, result.balance)).catch((error: unknown) => reportFailure(error, row.accountId));
    }
  }
  return { opened, skipped };
}

async function cancelPaused(now: Date, campaignId?: string): Promise<void> {
  await db.gridCampaignRun.updateMany({
    where: { OR: [{ status: "pending" }, { status: "running", claimedAt: { lt: new Date(now.getTime() - LEASE_MS) } }], campaign: { active: false }, ...(campaignId ? { campaignId } : {}) },
    data: { status: "cancelled", finishedAt: now, error: "paused", quotedCredits: 0 },
  });
}

function readyWhere(now: Date, campaignId?: string) {
  return {
    OR: [{ status: "pending", readyAt: { lte: now } }, { status: "running", claimedAt: { lt: new Date(now.getTime() - LEASE_MS) } }],
    campaign: { active: true },
    ...(campaignId ? { campaignId } : {}),
  };
}

async function readyQueue(now: Date, perAccount: number, campaignId?: string): Promise<Array<{ id: string; accountId: string }>> {
  const where = readyWhere(now, campaignId);
  const accounts = await db.gridCampaignRun.groupBy({ by: ["accountId"], where, _min: { slotAt: true }, orderBy: { _min: { slotAt: "asc" } }, take: 500 });
  const lanes = await Promise.all(
    accounts.map((account) => db.gridCampaignRun.findMany({ where: { ...where, accountId: account.accountId }, orderBy: [{ slotAt: "asc" }, { createdAt: "asc" }], take: perAccount, select: { id: true, accountId: true } })),
  );
  return fairOrder(lanes.flat());
}

async function claimRun(id: string, now: Date) {
  const taken = await db.gridCampaignRun.updateMany({
    where: { id, OR: [{ status: "pending", readyAt: { lte: now } }, { status: "running", claimedAt: { lt: new Date(now.getTime() - LEASE_MS) } }] },
    data: { status: "running", claimedAt: now, attempts: { increment: 1 } },
  });
  if (taken.count !== 1) return null;
  return db.gridCampaignRun.findUnique({ where: { id }, include: { campaign: true } });
}

async function settlePrevious(run: Claimed): Promise<{ id: string; credits: number } | null> {
  if (run.attempts <= 1) return null;
  const reference = `grade:${run.campaign.profileId}:${runKey(run.id, run.attempts - 1)}`;
  const reading = await db.gridReading.findUnique({ where: { accountId_reference: { accountId: run.accountId, reference } }, select: { id: true, credits: true } });
  if (reading) return reading;
  const [debit, refund] = await Promise.all([
    db.creditMovement.findUnique({ where: { accountId_reference: { accountId: run.accountId, reference } }, select: { credits: true } }),
    db.creditMovement.findUnique({ where: { accountId_reference: { accountId: run.accountId, reference: `reembolso:${reference}` } }, select: { id: true } }),
  ]);
  if (debit && debit.credits < 0 && !refund) await gridStoreDeps(run.accountId).refund(run.accountId, -debit.credits, `reembolso:${reference}`, storedLevel(run.campaign.level));
  return null;
}

async function finish(run: Claimed, data: { status: string; error?: string | null; readyAt?: Date; gridReadingId?: string | null; credits?: number }, now: Date): Promise<boolean> {
  const terminal = data.status !== "pending";
  const saved = await db.gridCampaignRun.updateMany({
    where: { id: run.id, status: "running", attempts: run.attempts },
    data: { status: data.status, error: data.error ?? null, ...(data.readyAt ? { readyAt: data.readyAt } : {}), ...(data.gridReadingId ? { gridReadingId: data.gridReadingId } : {}), credits: data.credits ?? 0, ...(terminal ? { finishedAt: now, quotedCredits: 0 } : {}) },
  });
  return saved.count === 1;
}

async function compared(accountId: string, readingId: string): Promise<RankReading | null> {
  const reading = await db.gridReading.findUnique({ where: { id: readingId }, select: { readAt: true, nearAverage: true, size: true, pinsJson: true, spacingMeters: true, profileId: true, keyword: true } });
  if (!reading) return null;
  const previous = await db.gridReading.findFirst({
    where: { accountId, profileId: reading.profileId, keyword: reading.keyword, source: "real", size: reading.size, pinsJson: reading.pinsJson, spacingMeters: reading.spacingMeters, readAt: { lt: reading.readAt }, id: { not: readingId } },
    orderBy: { readAt: "desc" },
    select: { nearAverage: true },
  });
  return previous ? { keyword: reading.keyword, before: previous.nearAverage, now: reading.nearAverage } : null;
}

type Slot = { accountId: string; campaignId: string; profileId: string; slotAt: Date };

async function hasOpenRuns(campaignId: string, slotAt: Date): Promise<boolean> {
  return (await db.gridCampaignRun.count({ where: { campaignId, slotAt, status: { in: [...OPEN_STATUSES] } } })) > 0;
}

async function announceSlot({ accountId, campaignId, profileId, slotAt }: Slot, deps: SchedulerDeps): Promise<void> {
  if (await hasOpenRuns(campaignId, slotAt)) return;
  const slot = { campaignId, slotAt };
  const done = await db.gridCampaignRun.findMany({ where: { ...slot, status: "done", gridReadingId: { not: null } }, orderBy: { createdAt: "asc" }, select: { gridReadingId: true } });
  const readings = (await Promise.all(done.map(({ gridReadingId }) => compared(accountId, gridReadingId!)))).filter((reading) => reading !== null);
  if (readings.length) await deps.alertDrops(accountId, profileId, readings).catch((error: unknown) => reportFailure(error, accountId));
  await deps.runFinished?.(accountId, { ...slot, profileId }).catch((error: unknown) => reportFailure(error, accountId));
}

async function closeForgottenSlots(deps: SchedulerDeps, campaignId?: string): Promise<void> {
  const now = deps.now().getTime();
  const ended = await db.gridCampaignRun.groupBy({
    by: ["campaignId"],
    where: { finishedAt: { gte: new Date(now - FORGOTTEN_AFTER_MS), lt: new Date(now - LEASE_MS) }, status: { in: ["done", "failed", "skipped_balance"] }, ...(campaignId ? { campaignId } : {}) },
    _max: { slotAt: true, finishedAt: true },
  });
  const campaigns = new Map((await db.gridCampaign.findMany({ where: { id: { in: ended.map((slot) => slot.campaignId) }, active: true }, select: { id: true, accountId: true, profileId: true, lastAt: true } })).map((row) => [row.id, row]));
  for (const { campaignId: id, _max } of ended) {
    const campaign = campaigns.get(id);
    if (!campaign || !_max.slotAt || !_max.finishedAt || (campaign.lastAt && campaign.lastAt >= _max.finishedAt)) continue;
    if (await hasOpenRuns(id, _max.slotAt)) continue;
    const slot = { accountId: campaign.accountId, campaignId: id, profileId: campaign.profileId, slotAt: _max.slotAt };
    await refreshSummary(id, slot.slotAt, () => announceSlot(slot, deps)).catch((error: unknown) => reportFailure(error, campaign.accountId));
  }
}

type Outcome = "done" | "pending" | "failed" | "skipped_balance" | "cancelled" | "lost";

async function processRun(run: Claimed, deps: SchedulerDeps): Promise<{ outcome: Outcome; source: boolean }> {
  const now = deps.now();
  const campaign = run.campaign;
  if (!campaign.active) {
    await finish(run, { status: "cancelled", error: "paused" }, now);
    return { outcome: "cancelled", source: false };
  }
  const profile = await db.googleProfile.findFirst({ where: { id: campaign.profileId, accountId: run.accountId, active: true }, select: { id: true } });
  if (!profile) {
    await finish(run, { status: "failed", error: "sem_perfil" }, now);
    await refreshSummary(campaign.id, run.slotAt);
    return { outcome: "failed", source: false };
  }
  const earlier = await settlePrevious(run);
  const shape = shapeFromRow(campaign);
  let outcome: GridOutcome;
  if (earlier) outcome = { ok: true, id: earlier.id, charged: earlier.credits };
  else {
    try {
      outcome = await deps.runGrid({
        accountId: run.accountId,
        profileId: campaign.profileId,
        keyword: run.keyword,
        size: shape.size,
        pins: shape.pins,
        spacingKm: spacingKm(shape.spacing),
        center: storedGridCenter(campaign),
        level: shape.level,
        key: runKey(run.id, run.attempts),
        language: campaign.language,
      });
    } catch {
      outcome = { ok: false, codigo: "api" };
    }
  }
  const decision = decideRun(outcome, run.attempts, deps.now());
  const done = deps.now();
  let saved: boolean;
  if (decision.status === "done") {
    const credits = (await db.gridReading.findUnique({ where: { id: decision.gridReadingId }, select: { credits: true } }))?.credits ?? decision.credits;
    saved = await finish(run, { status: "done", gridReadingId: decision.gridReadingId, credits }, done);
  } else if (decision.status === "pending") saved = await finish(run, { status: "pending", error: decision.error, readyAt: decision.readyAt }, done);
  else saved = await finish(run, { status: decision.status, error: decision.error }, done);
  if (!saved) return { outcome: "lost", source: false };
  if (decision.status === "skipped_balance") {
    await db.gridCampaignRun.updateMany({ where: { campaignId: campaign.id, slotAt: run.slotAt, status: "pending" }, data: { status: "skipped_balance", error: "saldo", finishedAt: done, quotedCredits: 0 } });
    const balance = await readBalance(run.accountId);
    const open = await db.gridCampaignRun.count({ where: { campaignId: campaign.id, slotAt: run.slotAt, status: "skipped_balance" } });
    await deps.alertBalance(run.accountId, await noticeFor(campaign, run.slotAt, open * (run.quotedCredits || 0), balance)).catch((error: unknown) => reportFailure(error, run.accountId));
  }
  if (decision.status === "pending") await cancelPaused(done, campaign.id);
  await refreshSummary(campaign.id, run.slotAt, () => announceSlot({ accountId: run.accountId, campaignId: campaign.id, profileId: campaign.profileId, slotAt: run.slotAt }, deps));
  const source = !outcome.ok && SOURCE_ERRORS.has(outcome.codigo);
  return { outcome: decision.status, source };
}

export async function runCampaigns(deps: SchedulerDeps = liveDeps(), options: Partial<SchedulerOptions> = {}): Promise<SchedulerSummary> {
  const settings = { ...schedulerDefaults(), ...options };
  const started = deps.clock();
  const summary: SchedulerSummary = { adopted: 0, slotsOpened: 0, slotsSkipped: 0, claimed: 0, done: 0, retrying: 0, failed: 0, skippedBalance: 0, stoppedBy: "empty", accounts: 0 };
  if (!settings.campaignId) summary.adopted = await adoptLegacySchedules().catch((error: unknown) => reportFailure(error).then(() => 0));
  await cancelPaused(deps.now(), settings.campaignId);
  await closeForgottenSlots(deps, settings.campaignId);
  const slots = await openDueSlots(deps, settings.dueLimit, settings.campaignId);
  summary.slotsOpened = slots.opened;
  summary.slotsSkipped = slots.skipped;
  const queue = await readyQueue(deps.now(), settings.maxGrids, settings.campaignId);
  summary.accounts = new Set(queue.map((item) => item.accountId)).size;
  let next = 0;
  let sourceDown = false;
  const stop = (): SchedulerSummary["stoppedBy"] | null => {
    if (sourceDown) return "source";
    if (summary.claimed >= settings.maxGrids) return "max";
    if (deps.clock() - started >= settings.budgetMs) return "budget";
    if (next >= queue.length) return "empty";
    return null;
  };
  const worker = async () => {
    for (;;) {
      const reason = stop();
      if (reason) {
        if (summary.stoppedBy === "empty" || reason !== "empty") summary.stoppedBy = reason;
        return;
      }
      const item = queue[next]!;
      next += 1;
      const run = await claimRun(item.id, deps.now());
      if (!run) continue;
      summary.claimed += 1;
      let result: { outcome: Outcome; source: boolean };
      try {
        result = await processRun(run, deps);
      } catch (error) {
        await reportFailure(error, run.accountId);
        result = { outcome: "lost", source: false };
      }
      if (result.source) sourceDown = true;
      if (result.outcome === "done") summary.done += 1;
      else if (result.outcome === "pending") summary.retrying += 1;
      else if (result.outcome === "failed") summary.failed += 1;
      else if (result.outcome === "skipped_balance") summary.skippedBalance += 1;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, settings.concurrency) }, worker));
  return summary;
}

export type RunNowResult =
  | { ok: true; slotAt: Date }
  | { ok: false; code: "saldo"; balance: number; requested: number }
  | { ok: false; code: "nao_achou" | "pausada" | "sem_perfil" | "taken" | "vazia" };

export async function queueCampaignNow(accountId: string, id: string, now: Date): Promise<RunNowResult> {
  const row = await db.gridCampaign.findFirst({ where: { id, accountId } });
  if (!row) return { ok: false, code: "nao_achou" };
  if (!row.active) return { ok: false, code: "pausada" };
  const profile = await db.googleProfile.findFirst({ where: { id: row.profileId, accountId, active: true }, select: { id: true } });
  if (!profile) return { ok: false, code: "sem_perfil" };
  const slotAt = new Date(Math.floor(now.getTime() / 1000) * 1000);
  const opened = await openSlot(row, slotAt, now, { advance: false, shortBalance: "refuse" });
  if (opened.ok) return { ok: true, slotAt };
  if (opened.code === "saldo") return { ok: false, code: "saldo", balance: opened.balance, requested: opened.requested };
  return { ok: false, code: opened.code };
}
