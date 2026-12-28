import "server-only";

import { readBalance } from "@/features/gbp/balance";
import { storedGridCenter, withinReach } from "@/features/grid/grid-center";
import { gridSize, DEFAULT_SIZE, DEFAULT_SPACING, DEFAULT_LEVEL, LEVEL_DEPTH, spacingKm, storedLevel, top3Percent, type Center, type PinOffset } from "@/features/grid/model";
import { gridMetrics } from "@/features/grid/metrics";
import { knownBusinessPosition, readingShapeKey, storedRanks } from "@/features/grid/store";
import { db } from "@/platform/db/db";

import {
  campaignCost,
  campaignStatus,
  DEFAULT_TIME_ZONE,
  firstSlot,
  OPEN_STATUSES,
  readSummary,
  shapeFromRow,
  slotAfter,
  storedKeywords,
  summarizeSlot,
  zonedParts,
  zonedWeekday,
  type CampaignCost,
  type CampaignFrequency,
  type CampaignInput,
  type CampaignSchedule,
  type CampaignShape,
  type CampaignStatus,
  type CampaignSummary,
} from "./model";

export type CampaignRow = NonNullable<Awaited<ReturnType<typeof db.gridCampaign.findFirst>>>;

export type CampaignView = {
  id: string;
  profileId: string;
  profileName: string;
  keywords: string[];
  shape: CampaignShape;
  schedule: CampaignSchedule;
  center: Center | null;
  language: string;
  active: boolean;
  nextAt: Date;
  lastAt: Date | null;
  status: CampaignStatus;
  summary: CampaignSummary | null;
  cost: CampaignCost;
};

function scheduleFromRow(row: Pick<CampaignRow, "frequency" | "weekday" | "hour" | "timeZone">): CampaignSchedule {
  const frequency: CampaignFrequency = row.frequency === "biweekly" || row.frequency === "monthly" ? row.frequency : "weekly";
  return { frequency, weekday: row.weekday, hour: row.hour, timeZone: row.timeZone || DEFAULT_TIME_ZONE };
}

function campaignView(row: CampaignRow, profileName: string): CampaignView {
  const keywords = storedKeywords(row.keywordsJson);
  const shape = shapeFromRow(row);
  const schedule = scheduleFromRow(row);
  return {
    id: row.id,
    profileId: row.profileId,
    profileName,
    keywords,
    shape,
    schedule,
    center: storedGridCenter(row),
    language: row.language,
    active: row.active,
    nextAt: row.nextAt,
    lastAt: row.lastAt,
    status: campaignStatus(row.lastStatus),
    summary: readSummary(row.lastSummaryJson),
    cost: campaignCost(shape, keywords.length, schedule.frequency),
  };
}

const LEGACY_STATUS: Record<string, CampaignStatus> = { ok: "ok", saldo: "balance" };

export async function adoptLegacySchedules(accountId?: string): Promise<number> {
  const legacy = await db.scheduledRun.findMany({ where: { type: "grade", campaignId: null, ...(accountId ? { accountId } : {}) }, take: 500 });
  let adopted = 0;
  for (const row of legacy) {
    const keyword = row.keyword.trim();
    if (!keyword) continue;
    const local = zonedParts(row.nextAt, DEFAULT_TIME_ZONE);
    const created = await db.$transaction(async (tx) => {
      const taken = await tx.scheduledRun.updateMany({ where: { id: row.id, campaignId: null }, data: { campaignId: "adopting" } });
      if (taken.count !== 1) return null;
      const campaign = await tx.gridCampaign.upsert({
        where: { legacyRunId: row.id },
        update: { accountId: row.accountId },
        create: {
          accountId: row.accountId,
          profileId: row.profileId,
          keywordsJson: JSON.stringify([keyword]),
          size: gridSize(row.size) ?? DEFAULT_SIZE,
          spacingMeters: DEFAULT_SPACING,
          level: DEFAULT_LEVEL,
          pinsJson: null,
          language: "pt",
          frequency: row.frequency === "mensal" ? "monthly" : "weekly",
          weekday: zonedWeekday(row.nextAt, DEFAULT_TIME_ZONE),
          hour: local.hour,
          timeZone: DEFAULT_TIME_ZONE,
          active: row.active,
          nextAt: row.nextAt,
          lastAt: row.lastAt,
          lastStatus: row.lastStatus ? (LEGACY_STATUS[row.lastStatus] ?? "failed") : null,
          legacyRunId: row.id,
          createdAt: row.createdAt,
        },
        select: { id: true },
      });
      await tx.scheduledRun.update({ where: { id: row.id }, data: { campaignId: campaign.id } });
      return campaign.id;
    });
    if (created) adopted += 1;
  }
  return adopted;
}

type ListedProfiles = readonly string[] | "every";

async function profileNames(accountId: string, profileIds: ListedProfiles): Promise<Map<string, string>> {
  const profiles = await db.googleProfile.findMany({ where: { accountId, ...(profileIds === "every" ? {} : { id: { in: [...profileIds] } }) }, select: { id: true, name: true } });
  return new Map(profiles.map((p) => [p.id, p.name]));
}

function lacksMetrics(row: CampaignRow): Date | null {
  const summary = readSummary(row.lastSummaryJson);
  if (!summary || summary.done === 0 || summary.atrp !== null) return null;
  const slotAt = new Date(summary.slotAt);
  return Number.isNaN(slotAt.getTime()) ? null : slotAt;
}

export async function listCampaigns(accountId: string, profileIds: ListedProfiles): Promise<CampaignView[]> {
  await adoptLegacySchedules(accountId);
  const where = { accountId, ...(profileIds === "every" ? {} : { profileId: { in: [...profileIds] } }) };
  const order = [{ active: "desc" as const }, { nextAt: "asc" as const }, { createdAt: "asc" as const }];
  const [first, names] = await Promise.all([db.gridCampaign.findMany({ where, orderBy: order }), profileNames(accountId, profileIds)]);
  const stale = first.flatMap((row) => {
    const slotAt = lacksMetrics(row);
    return slotAt ? [{ id: row.id, slotAt }] : [];
  });
  for (const row of stale) await refreshSummary(row.id, row.slotAt);
  const rows = stale.length ? await db.gridCampaign.findMany({ where, orderBy: order }) : first;
  return rows.filter((row) => names.has(row.profileId)).map((row) => campaignView(row, names.get(row.profileId)!));
}

export async function readCampaign(accountId: string, id: string): Promise<CampaignView | null> {
  const row = await db.gridCampaign.findFirst({ where: { id, accountId } });
  if (!row) return null;
  const profile = await db.googleProfile.findFirst({ where: { id: row.profileId, accountId }, select: { name: true } });
  return profile ? campaignView(row, profile.name) : null;
}

function shapeData(shape: CampaignShape) {
  return { size: shape.size, spacingMeters: shape.spacing, level: shape.level, pinsJson: shape.pins ? JSON.stringify(shape.pins) : null };
}

function scheduleData(schedule: CampaignSchedule) {
  return { frequency: schedule.frequency, weekday: schedule.weekday, hour: schedule.hour, timeZone: schedule.timeZone };
}

async function activeProfile(accountId: string, profileId: string): Promise<{ id: string; name: string } | null> {
  return db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true } });
}

export type SaveResult = { ok: true; campaign: CampaignView } | { ok: false; code: "sem_perfil" | "nao_achou" | "center_too_far" };

function centerData(center: Center | null) {
  return { centerLatitude: center?.latitude ?? null, centerLongitude: center?.longitude ?? null };
}

async function centerFits(accountId: string, profileId: string, center: Center | null | undefined): Promise<boolean> {
  if (!center) return true;
  const business = await knownBusinessPosition(accountId, profileId);
  return !business || withinReach(business, center);
}

export async function createCampaign(accountId: string, profileId: string, input: CampaignInput, options: { runNow: boolean }, now = new Date()): Promise<SaveResult> {
  const profile = await activeProfile(accountId, profileId);
  if (!profile) return { ok: false, code: "sem_perfil" };
  if (!(await centerFits(accountId, profile.id, input.center))) return { ok: false, code: "center_too_far" };
  const row = await db.gridCampaign.create({
    data: {
      accountId,
      profileId: profile.id,
      keywordsJson: JSON.stringify(input.keywords),
      language: input.language,
      ...shapeData(input.shape),
      ...scheduleData(input.schedule),
      ...centerData(input.center ?? null),
      active: true,
      nextAt: options.runNow ? now : firstSlot(input.schedule, now),
    },
  });
  return { ok: true, campaign: campaignView(row, profile.name) };
}

export type CampaignPatch = Partial<CampaignInput> & { profileId?: string };

function sameSchedule(a: CampaignSchedule, b: CampaignSchedule): boolean {
  return a.frequency === b.frequency && a.weekday === b.weekday && a.hour === b.hour && a.timeZone === b.timeZone;
}

export async function updateCampaign(accountId: string, id: string, patch: CampaignPatch, now = new Date()): Promise<SaveResult> {
  const row = await db.gridCampaign.findFirst({ where: { id, accountId } });
  if (!row) return { ok: false, code: "nao_achou" };
  const profile = patch.profileId ? await activeProfile(accountId, patch.profileId) : await db.googleProfile.findFirst({ where: { id: row.profileId, accountId }, select: { id: true, name: true } });
  if (!profile) return { ok: false, code: "sem_perfil" };
  const center = patch.center === undefined ? storedGridCenter(row) : patch.center;
  if (!(await centerFits(accountId, profile.id, center))) return { ok: false, code: "center_too_far" };
  const schedule = patch.schedule ?? scheduleFromRow(row);
  const moved = !sameSchedule(schedule, scheduleFromRow(row));
  const updated = await db.gridCampaign.update({
    where: { id },
    data: {
      profileId: profile.id,
      ...(patch.keywords ? { keywordsJson: JSON.stringify(patch.keywords) } : {}),
      ...(patch.language ? { language: patch.language } : {}),
      ...(patch.shape ? shapeData(patch.shape) : {}),
      ...(patch.center === undefined ? {} : centerData(patch.center)),
      ...scheduleData(schedule),
      ...(moved && row.active && row.nextAt.getTime() > now.getTime() ? { nextAt: firstSlot(schedule, now) } : {}),
    },
  });
  return { ok: true, campaign: campaignView(updated, profile.name) };
}

export async function setCampaignActive(accountId: string, id: string, active: boolean, now = new Date()): Promise<SaveResult> {
  const row = await db.gridCampaign.findFirst({ where: { id, accountId } });
  if (!row) return { ok: false, code: "nao_achou" };
  const profile = await db.googleProfile.findFirst({ where: { id: row.profileId, accountId }, select: { name: true } });
  if (!profile) return { ok: false, code: "sem_perfil" };
  if (row.active === active) return { ok: true, campaign: campaignView(row, profile.name) };
  const updated = await db.$transaction(async (tx) => {
    if (!active) {
      await tx.gridCampaignRun.updateMany({ where: { campaignId: id, status: "pending" }, data: { status: "cancelled", finishedAt: now, error: "paused" } });
      return tx.gridCampaign.update({ where: { id }, data: { active: false } });
    }
    return tx.gridCampaign.update({ where: { id }, data: { active: true, nextAt: firstSlot(scheduleFromRow(row), now) } });
  });
  return { ok: true, campaign: campaignView(updated, profile.name) };
}

export async function deleteCampaign(accountId: string, id: string): Promise<boolean> {
  const removed = await db.gridCampaign.deleteMany({ where: { id, accountId } });
  return removed.count === 1;
}

export type SlotResult =
  | { ok: true; slotAt: Date; queued: number; credits: number }
  | { ok: false; code: "saldo"; balance: number; requested: number; slotAt: Date }
  | { ok: false; code: "taken" | "vazia" };

export async function openSlot(row: CampaignRow, slotAt: Date, now: Date, mode: { advance: boolean; shortBalance: "skip" | "refuse" }): Promise<SlotResult> {
  const keywords = storedKeywords(row.keywordsJson);
  const shape = shapeFromRow(row);
  const cost = campaignCost(shape, keywords.length, scheduleFromRow(row).frequency);
  if (!keywords.length) return { ok: false, code: "vazia" };
  return db.$transaction(async (tx): Promise<SlotResult> => {
    if (mode.advance) {
      const moved = await tx.gridCampaign.updateMany({ where: { id: row.id, active: true, nextAt: row.nextAt }, data: { nextAt: slotAfter(scheduleFromRow(row), slotAt, now) } });
      if (moved.count !== 1) return { ok: false, code: "taken" };
    }
    const existing = await tx.gridCampaignRun.count({ where: { campaignId: row.id, slotAt } });
    if (existing) return { ok: false, code: "taken" };
    const [balance, reserved] = await Promise.all([
      readBalance(row.accountId, tx),
      tx.gridCampaignRun.aggregate({ where: { accountId: row.accountId, status: { in: [...OPEN_STATUSES] } }, _sum: { quotedCredits: true } }),
    ]);
    const free = balance - (reserved._sum.quotedCredits ?? 0);
    const enough = cost.perRun === 0 || free >= cost.perRun;
    if (!enough && mode.shortBalance === "refuse") return { ok: false, code: "saldo", balance: Math.max(0, free), requested: cost.perRun, slotAt };
    for (const keyword of keywords) {
      await tx.gridCampaignRun.create({
        data: {
          campaignId: row.id,
          accountId: row.accountId,
          keyword,
          slotAt,
          status: enough ? "pending" : "skipped_balance",
          quotedCredits: enough ? cost.perGrid : 0,
          readyAt: now,
          finishedAt: enough ? null : now,
          error: enough ? null : "saldo",
        },
      });
    }
    if (!enough) return { ok: false, code: "saldo", balance: Math.max(0, free), requested: cost.perRun, slotAt };
    return { ok: true, slotAt, queued: keywords.length, credits: cost.perRun };
  });
}

export async function refreshSummary(campaignId: string, slotAt: Date, announce: () => Promise<void> = async () => {}): Promise<void> {
  const rows = await db.gridCampaignRun.findMany({ where: { campaignId, slotAt }, select: { status: true, credits: true, gridReadingId: true, finishedAt: true } });
  const ids = rows.flatMap((row) => (row.gridReadingId ? [row.gridReadingId] : []));
  const readings = ids.length ? await db.gridReading.findMany({ where: { id: { in: ids } }, select: { id: true, average: true, inTop3: true, total: true, credits: true, level: true, pointsJson: true } }) : [];
  const byId = new Map(readings.map((reading) => [reading.id, reading]));
  const { status, summary, finishedAt } = summarizeSlot(
    slotAt,
    rows.map((row) => {
      const reading = row.gridReadingId ? byId.get(row.gridReadingId) : undefined;
      const metrics = reading ? gridMetrics(storedRanks(reading.pointsJson), LEVEL_DEPTH[storedLevel(reading.level)]) : null;
      return { status: row.status, credits: reading?.credits ?? row.credits, average: reading?.average ?? null, inTop3: reading?.inTop3 ?? null, total: reading?.total ?? null, finishedAt: row.finishedAt, metrics };
    }),
  );
  const latest = await db.gridCampaignRun.findFirst({ where: { campaignId }, orderBy: { slotAt: "desc" }, select: { slotAt: true } });
  const isLatest = !latest || latest.slotAt.getTime() <= slotAt.getTime();
  if (isLatest) await db.gridCampaign.updateMany({ where: { id: campaignId }, data: { lastStatus: status, lastSummaryJson: JSON.stringify(summary) } });
  await announce();
  if (isLatest && finishedAt) await db.gridCampaign.updateMany({ where: { id: campaignId }, data: { lastAt: finishedAt } });
}

export type CampaignRunView = { id: string; keyword: string; status: string; gridId: string | null; credits: number; error: string | null };

export async function slotRuns(campaignId: string, slotAt: Date): Promise<CampaignRunView[]> {
  const rows = await db.gridCampaignRun.findMany({ where: { campaignId, slotAt }, orderBy: { createdAt: "asc" } });
  return rows.map((row) => ({ id: row.id, keyword: row.keyword, status: row.status, gridId: row.gridReadingId, credits: row.credits, error: row.error }));
}

export type KeywordResult = { keyword: string; gridId: string | null; top3: number | null; change: number | null };

export type CampaignWithResults = CampaignView & { results: KeywordResult[] };

async function lastGrids(accountId: string, campaign: CampaignView) {
  const runs = await db.gridCampaignRun.findMany({
    where: { campaignId: campaign.id, accountId, status: "done", gridReadingId: { not: null } },
    orderBy: { slotAt: "desc" },
    take: campaign.keywords.length * 2,
    select: { keyword: true, gridReadingId: true },
  });
  const ids = runs.flatMap((run) => run.gridReadingId ?? []);
  const grids = ids.length ? await db.gridReading.findMany({ where: { id: { in: ids }, accountId }, select: { id: true, size: true, pinsJson: true, spacingMeters: true, inTop3: true, total: true } }) : [];
  const byId = new Map(grids.map((grid) => [grid.id, grid]));
  return runs.flatMap((run) => {
    const grid = byId.get(run.gridReadingId ?? "");
    return grid ? [{ keyword: run.keyword, id: grid.id, shape: readingShapeKey(grid), top3: top3Percent(grid.inTop3, grid.total) }] : [];
  });
}

export async function withLastResults(accountId: string, campaigns: readonly CampaignView[]): Promise<CampaignWithResults[]> {
  return Promise.all(
    campaigns.map(async (campaign) => {
      const grids = await lastGrids(accountId, campaign);
      const results = campaign.keywords.map((keyword): KeywordResult => {
        const [latest, before] = grids.filter((grid) => grid.keyword === keyword);
        if (!latest) return { keyword, gridId: null, top3: null, change: null };
        return { keyword, gridId: latest.id, top3: latest.top3, change: before?.shape === latest.shape ? latest.top3 - before.top3 : null };
      });
      return { ...campaign, results };
    }),
  );
}

export type KeywordSchedule = { campaignId: string; keyword: string; frequency: CampaignFrequency; size: number; spacingKm: number; pins: PinOffset[] | null; active: boolean; nextAt: Date; timeZone: string; lastAt: Date | null; status: CampaignStatus };

export async function keywordSchedules(accountId: string, profileId: string): Promise<KeywordSchedule[]> {
  const campaigns = await listCampaigns(accountId, [profileId]);
  return campaigns.flatMap((c) =>
    c.keywords.map((keyword) => ({ campaignId: c.id, keyword, frequency: c.schedule.frequency, size: c.shape.size, spacingKm: spacingKm(c.shape.spacing), pins: c.shape.pins, active: c.active, nextAt: c.nextAt, timeZone: c.schedule.timeZone, lastAt: c.lastAt, status: c.status })),
  );
}

export async function saveKeywordCampaign(accountId: string, profileId: string, keyword: string, size: number, frequency: CampaignFrequency | "off", now = new Date()): Promise<void> {
  const campaigns = await listCampaigns(accountId, [profileId]);
  const same = campaigns.filter((c) => c.keywords.length === 1 && c.keywords[0]!.toLocaleLowerCase() === keyword.toLocaleLowerCase());
  if (frequency === "off") {
    for (const c of same) await setCampaignActive(accountId, c.id, false, now);
    return;
  }
  const side = gridSize(size) ?? DEFAULT_SIZE;
  const found = same[0];
  if (!found) {
    const local = zonedParts(now, DEFAULT_TIME_ZONE);
    await createCampaign(
      accountId,
      profileId,
      { keywords: [keyword], language: "pt", shape: { size: side, spacing: DEFAULT_SPACING, pins: null, level: DEFAULT_LEVEL }, schedule: { frequency, weekday: zonedWeekday(now, DEFAULT_TIME_ZONE), hour: local.hour, timeZone: DEFAULT_TIME_ZONE } },
      { runNow: true },
      now,
    );
    return;
  }
  await db.gridCampaign.update({
    where: { id: found.id },
    data: { frequency, size: side, pinsJson: null, ...(found.active ? {} : { active: true, nextAt: now }) },
  });
}
