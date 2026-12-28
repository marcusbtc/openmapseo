import "server-only";

import { publicUrl } from "@/platform/config";
import { hashPassword } from "@/platform/crypto/crypto";
import { db } from "@/platform/db/db";
import type { Prisma } from "@/generated/prisma/client";
import { EmailUnavailable, sendEmail } from "@/platform/email";
import type { ReviewsResult, PostsResult } from "@/features/engines/analyses";
import { withConnection } from "@/platform/google-connection/connection";
import { performanceClient, PerformanceError } from "@/platform/google-business/performance-api";
import { isTokenFailure } from "@/platform/google-connection/types";
import { auditProfile, parseProfile } from "@/features/health/health";
import { storedGridCenter } from "@/features/grid/grid-center";
import { storedSpacing } from "@/features/grid/lattice";
import { LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { readingShapeKey, storedPoints, storedRanks, type GridRow } from "@/features/grid/store";
import { otherBusinessesOf } from "@/features/insights/stored-state";
import { storedKeywords } from "@/features/campaigns/model";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { aiGridReportRuns } from "@/features/ai-grid/report-store";
import { storedRecommendations } from "@/features/recommendations/service";
import { reportJobError } from "@/platform/observability/jobs";
import { forEachLimited } from "@/platform/cron/pool";

import { clientBrand, reportBrand } from "../brand/brand";
import { hidesNext, withoutOtherBusinesses } from "../shared-report/client-view";
import { emailSignature, readBrand } from "../brand/brand-base";
import { monthWindows, buildData, firstMonthDay, summarizeMonthInsights } from "./monthly";
import {
  isLanguage,
  periodBounds,
  periodOf,
  previousPeriod,
  type ReportLanguage,
} from "./report-period";
import {
  readData,
  type ReportData,
  type HealthItemInput,
  type EngineReading,
  type CampaignRunInput,
  type ReportArea,
} from "../report-data";
import { buildEmail } from "./report-email";
import { refusedError } from "./refused-emails";
import { nextSend } from "./schedule-inputs";
import { reportTranslator } from "../copy";
import { newShareToken } from "../shared-report/share-token";

export type SavedReport = Awaited<ReturnType<typeof db.clientReport.findFirstOrThrow>>;

function read<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function latestReading<T>(accountId: string, engine: "avaliacoes" | "postagens", profile: { placeId: string | null; cid: string | null }, until: Date): Promise<EngineReading<T> | null> {
  const places = [profile.placeId ? `place:${profile.placeId}` : null, profile.cid ? `cid:${profile.cid}` : null].filter((l): l is string => l !== null);
  if (places.length === 0) return null;
  const OR = places.flatMap((l) => [{ targetKey: l }, { targetKey: { startsWith: `${l}|` } }]);
  const row = await db.engineAnalysis.findFirst({
    where: { accountId, engine, status: "pronta", createdAt: { lte: until }, OR },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, resultJson: true },
  });
  const result = read<T>(row?.resultJson ?? null);
  return row && result ? { createdAt: row.createdAt, result } : null;
}

const GRID_COLUMNS = { keyword: true, size: true, level: true, pinsJson: true, spacingMeters: true, nearAverage: true, inTop3: true, total: true, readAt: true, pointsJson: true, latitude: true, longitude: true, centerLatitude: true, centerLongitude: true } as const;

function areaOf(row: Pick<GridRow, "pointsJson" | "spacingMeters" | "latitude" | "longitude" | "centerLatitude" | "centerLongitude">): ReportArea {
  const business = row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude };
  return {
    center: storedGridCenter(row) ?? business,
    business,
    spacing: storedSpacing(row.spacingMeters),
    pins: storedPoints(row.pointsJson).map(({ row: line, column, rank }) => [line, column, rank]),
  };
}

async function reportGrids(accountId: string, profileId: string, start: Date, until: Date) {
  const base = { accountId, profileId, source: "real" } satisfies Prisma.GridReadingWhereInput;
  const [inMonth, before] = await Promise.all([
    db.gridReading.findMany({ where: { ...base, readAt: { gte: start, lt: until } }, orderBy: { readAt: "desc" }, take: 200, select: GRID_COLUMNS }),
    db.gridReading.findMany({ where: { ...base, readAt: { lt: start } }, orderBy: { readAt: "desc" }, distinct: ["keyword", "size", "pinsJson", "spacingMeters"], take: 100, select: GRID_COLUMNS }),
  ]);
  return [...inMonth, ...before].map((row) => {
    const { keyword, size, level, nearAverage, inTop3, total, readAt } = row;
    const area = areaOf(row);
    return { keyword, size, level, nearAverage, inTop3, total, readAt, shape: readingShapeKey(row), ...(area.pins.length ? { area } : {}) };
  });
}

const RANK_LOOKBACK_MS = 75 * 86_400_000;

async function reportCampaigns(accountId: string, profileId: string, until: Date): Promise<{ keywords: string[]; runs: CampaignRunInput[] } | undefined> {
  const campaigns = await db.gridCampaign.findMany({ where: { accountId, profileId }, orderBy: [{ active: "desc" }, { createdAt: "asc" }], select: { id: true, keywordsJson: true } });
  if (!campaigns.length) return undefined;
  const keywords = campaigns.flatMap((c) => storedKeywords(c.keywordsJson));
  const done = await db.gridCampaignRun.findMany({ where: { accountId, campaignId: { in: campaigns.map((c) => c.id) }, status: "done", gridReadingId: { not: null } }, select: { gridReadingId: true } });
  const ids = done.flatMap((r) => (r.gridReadingId ? [r.gridReadingId] : []));
  const readings = ids.length
    ? await db.gridReading.findMany({
        where: { id: { in: ids }, accountId, profileId, readAt: { lt: until, gte: new Date(until.getTime() - RANK_LOOKBACK_MS) } },
        select: { keyword: true, readAt: true, pointsJson: true, level: true },
      })
    : [];
  const runs = readings.map((r) => ({ keyword: r.keyword, readAt: r.readAt, ranks: storedRanks(r.pointsJson).map((p) => p.rank), depth: LEVEL_DEPTH[storedLevel(r.level)] }));
  return { keywords, runs };
}

const CHECK = { round: true, query: true, engine: true, hasAnswer: true, cited: true, sourceSite: true, doneAt: true } as const;

async function reportChecks(accountId: string, profileId: string, start: Date, until: Date) {
  const base = { accountId, profileId, status: "ok" } satisfies Prisma.AiOverviewCheckWhereInput;
  const latest = await db.aiOverviewCheck.findFirst({ where: { ...base, doneAt: { gte: start, lt: until } }, orderBy: { doneAt: "desc" }, select: { round: true } });
  if (!latest) return [];
  const previous = await db.aiOverviewCheck.findFirst({ where: { ...base, doneAt: { lt: start }, round: { not: latest.round } }, orderBy: { doneAt: "desc" }, select: { round: true } });
  const runs = previous ? [latest.round, previous.round] : [latest.round];
  return db.aiOverviewCheck.findMany({ where: { ...base, round: { in: runs } }, take: 300, select: CHECK });
}

async function healthItems(accountId: string, profileId: string, until: Date): Promise<HealthItemInput[]> {
  const row = await db.healthReading.findFirst({ where: { accountId, profileId, readAt: { lt: until } }, orderBy: { readAt: "desc" }, select: { profileJson: true } });
  const parsed = parseProfile(read<unknown>(row?.profileJson ?? null));
  return parsed.ok ? auditProfile(parsed.profile).items.map(({ id, state, pointsLost }) => ({ id, state, pointsLost })) : [];
}

const LOCAL_GOOGLE = /^accounts\/[\w-]+\/locations\/[\w-]+$/;
const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

async function insightsOfMonth(accountId: string, profile: { id: string; name: string; googleLocation: string | null }, period: string, now: Date): Promise<ReportData["insights"]> {
  const localGoogle = profile.googleLocation;
  if (!localGoogle || !LOCAL_GOOGLE.test(localGoogle)) return null;
  const windows = monthWindows(period, now);
  if (!windows) return null;
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } });
  if (!con?.validatedAt) return null;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const overflowed = new Promise<null>((resolve) => {
    deadline = setTimeout(() => resolve(null), INSIGHTS_TIMEOUT_MS);
  });
  const reading = withConnection(
    accountId,
    "GOOGLE_BUSINESS",
    async (c) => {
      const client = performanceClient({ token: c.token, local: localGoogle });
      const [series, terms, namesOther] = await Promise.all([
        client.daily(firstMonthDay(period), windows.until),
        client.terms(windows.from, windows.until).catch(() => []),
        otherBusinessesOf(accountId, profile),
      ]);
      return summarizeMonthInsights(series, terms.filter((term) => !namesOther(term.term)), windows);
    },
    dropped,
  ).catch((error: unknown) => {
    console.warn("[client-report] insights", error instanceof Error ? error.message : error);
    return null;
  });
  try {
    return await Promise.race([reading, overflowed]);
  } finally {
    clearTimeout(deadline);
  }
}

const INSIGHTS_TIMEOUT_MS = 20_000;

export async function buildReport(input: { accountId: string; profileId: string; period: string; language: ReportLanguage; now?: Date }): Promise<SavedReport | null> {
  const { accountId, profileId, period, language } = input;
  const now = input.now ?? new Date();
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId } });
  if (!profile) return null;
  const { start, end } = periodBounds(period);
  const until = now.getTime() < end.getTime() ? now : end;
  const untilReading = new Date(Math.min(now.getTime(), end.getTime() + 7 * 86_400_000));

  const [readings, reviews, posts, brand, grids, aiChecks, healthItemList, insights, known, campaigns, recommended, aiGrids] = await Promise.all([
    db.healthReading.findMany({ where: { accountId, profileId, readAt: { lt: until } }, select: { readAt: true, score: true, missing: true, partial: true } }),
    latestReading<ReviewsResult>(accountId, "avaliacoes", profile, untilReading),
    latestReading<PostsResult>(accountId, "postagens", profile, untilReading),
    reportBrand(accountId, profileId),
    reportGrids(accountId, profileId, start, until),
    reportChecks(accountId, profileId, start, until),
    healthItems(accountId, profileId, until),
    insightsOfMonth(accountId, profile, period, now),
    knownOwnRating(accountId, profile, until),
    reportCampaigns(accountId, profileId, until),
    storedRecommendations(accountId, profileId),
    aiGridReportRuns(accountId, profileId, profile.name, until),
  ]);
  const nextSteps = recommended && recommended.language === language ? { builtAt: recommended.builtAt.toISOString(), actions: recommended.actions.map(({ title, detail }) => ({ title, detail })) } : null;
  const rated = { ...profile, ratingHundredths: known.rating === null ? null : Math.round(known.rating * 100), reviewCount: known.reviewCount };

  const data = buildData({ period, now, profile: rated, readings, reviews, posts, grids, aiChecks, healthItems: healthItemList, insights, campaigns, nextSteps, ...(aiGrids.length ? { aiGrids } : {}) });
  const common = { language, dataJson: JSON.stringify(data), brandJson: JSON.stringify(brand) };
  return db.clientReport.upsert({
    where: { accountId_profileId_period: { accountId, profileId, period } },
    create: { accountId, profileId, period, token: newShareToken(), ...common },
    update: common,
  });
}

export async function buildRequestedReport(input: { accountId: string; profileId: string; when: unknown; language: unknown; now?: Date }): Promise<SavedReport | null> {
  const now = input.now ?? new Date();
  const period = input.when === "atual" ? periodOf(now) : previousPeriod(now);
  const schedule = await db.reportSchedule.findUnique({ where: { accountId_profileId: { accountId: input.accountId, profileId: input.profileId } }, select: { language: true } });
  const language = isLanguage(input.language) ? input.language : schedule && isLanguage(schedule.language) ? schedule.language : "en";
  return buildReport({ accountId: input.accountId, profileId: input.profileId, period, language, now });
}

export type ReportSummary = { id: string; profileId: string; period: string; token: string; language: string; sentAt: Date | null; sentTo: string | null; openedAt: Date | null; opens: number; sendError: string | null; updatedAt: Date; passwordProtected: boolean };

const SUMMARY = { id: true, profileId: true, period: true, token: true, language: true, sentAt: true, sentTo: true, openedAt: true, opens: true, sendError: true, updatedAt: true, passwordHash: true } as const;

export function reportSummary<R extends { passwordHash: string | null }>(row: R): Omit<R, "passwordHash"> & { passwordProtected: boolean } {
  const { passwordHash, ...rest } = row;
  return { ...rest, passwordProtected: passwordHash !== null };
}

export async function listAccountReports(accountId: string, profileId?: string): Promise<ReportSummary[]> {
  const rows = await db.clientReport.findMany({
    where: { accountId, ...(profileId ? { profileId } : {}) },
    orderBy: [{ period: "desc" }, { updatedAt: "desc" }],
    select: SUMMARY,
    take: 500,
  });
  return rows.map(reportSummary);
}

export async function setReportPassword(accountId: string, reportId: string, password: string | null, profileId?: string): Promise<ReportSummary | null> {
  const found = await db.clientReport.findFirst({ where: { id: reportId, accountId, ...(profileId ? { profileId } : {}) }, select: { id: true } });
  if (!found) return null;
  const row = await db.clientReport.update({ where: { id: found.id }, data: { passwordHash: password === null ? null : await hashPassword(password) }, select: SUMMARY });
  return reportSummary(row);
}

export type SendResult = { ok: true; sent: string[] } | { ok: false; code: "semEmail" | "falhou" | "dados" };

export function reportLinks(base: string, token: string) {
  const page = `${base}/report/${encodeURIComponent(token)}`;
  return { page, pdf: `${page}/pdf` };
}

export async function sendReport(rel: SavedReport, emails: string[]): Promise<SendResult> {
  const data = readData(rel.dataJson);
  if (!data) return { ok: false, code: "dados" };
  const language: ReportLanguage = isLanguage(rel.language) ? rel.language : "en";
  const brand = await clientBrand(rel.accountId, readBrand(rel.brandJson, data.client.name), rel.profileId);
  const links = reportLinks(await publicUrl(), rel.token);
  const [seen, hideNext] = await Promise.all([withoutOtherBusinesses(rel, data), hidesNext(rel)]);
  const { subject, html } = buildEmail(seen, brand, links, reportTranslator(language), language, { hideNext });

  const deliveries = await Promise.allSettled(emails.map((to) => sendEmail(to, subject, html, { requireProvider: true, signature: emailSignature(brand), layout: "client" })));
  const sent = emails.filter((_, i) => deliveries[i].status === "fulfilled");
  if (sent.length > 0) {
    const refused = emails.filter((email) => !sent.includes(email));
    await db.clientReport.update({ where: { id: rel.id }, data: { sentAt: new Date(), sentTo: sent.join(", "), sendError: refused.length ? refusedError(refused) : null } });
    return { ok: true, sent };
  }
  const reason = deliveries.find((e): e is PromiseRejectedResult => e.status === "rejected")?.reason;
  const withoutEmail = reason instanceof EmailUnavailable;
  if (!withoutEmail) console.error("[client-report]", reason);
  await db.clientReport.update({ where: { id: rel.id }, data: { sendError: withoutEmail ? "semEmail" : String(reason instanceof Error ? reason.message : reason).slice(0, 300) } });
  return { ok: false, code: withoutEmail ? "semEmail" : "falhou" };
}

export type ScheduledRun = { scheduleId: string; period: string; state: "enviado" | "jaEnviado" | "semPerfil" | "falhou" | "semEmail" };

const REPORTS_PER_CALL = 200;
const REPORTS_AT_ONCE = 3;

const REPORT_LEASE_MS = 60 * 60_000;

export async function runScheduled(now = new Date(), limit = REPORTS_PER_CALL): Promise<ScheduledRun[]> {
  const unclaimed = { OR: [{ claimedUntil: null }, { claimedUntil: { lte: now } }] };
  const claimedUntil = new Date(now.getTime() + REPORT_LEASE_MS);
  const due = await db.reportSchedule.findMany({ where: { active: true, nextAt: { lte: now }, ...unclaimed }, orderBy: { nextAt: "asc" }, take: limit });
  const output: ScheduledRun[] = [];
  await forEachLimited(due, REPORTS_AT_ONCE, async (ag) => {
    const period = previousPeriod(ag.nextAt);
    const next = nextSend(ag.day, now);
    const reserved = await db.reportSchedule.updateMany({ where: { id: ag.id, active: true, nextAt: ag.nextAt, ...unclaimed }, data: { claimedUntil } });
    if (reserved.count !== 1) return;
    const finish = (nextAt: Date) => db.reportSchedule.updateMany({ where: { id: ag.id, nextAt: ag.nextAt, claimedUntil }, data: { nextAt, claimedUntil: null } });

    const profile = await db.googleProfile.findFirst({ where: { id: ag.profileId, accountId: ag.accountId, active: true }, select: { id: true } });
    if (!profile) {
      await finish(next);
      output.push({ scheduleId: ag.id, period, state: "semPerfil" });
      return;
    }
    const existing = await db.clientReport.findUnique({ where: { accountId_profileId_period: { accountId: ag.accountId, profileId: ag.profileId, period } } });
    if (existing?.sentAt) {
      await finish(next);
      output.push({ scheduleId: ag.id, period, state: "jaEnviado" });
      return;
    }
    const language: ReportLanguage = isLanguage(ag.language) ? ag.language : "en";
    const emails = ag.emails.split(",").map((e) => e.trim()).filter(Boolean);
    try {
      const rel = await buildReport({ accountId: ag.accountId, profileId: ag.profileId, period, language, now });
      const r = rel ? await sendReport(rel, emails) : ({ ok: false, code: "dados" } as const);
      if (r.ok) {
        await finish(next);
        output.push({ scheduleId: ag.id, period, state: "enviado" });
        return;
      }
      await finish(retryDate(ag.nextAt, next, now));
      output.push({ scheduleId: ag.id, period, state: r.code === "semEmail" ? "semEmail" : "falhou" });
    } catch (error) {
      await reportJobError("client-reports", error, { accountId: ag.accountId });
      await finish(retryDate(ag.nextAt, next, now));
      output.push({ scheduleId: ag.id, period, state: "falhou" });
    }
  });
  return output;
}

const RESEND_WINDOW_MS = 7 * 86_400_000;

function retryDate(marked: Date, next: Date, now: Date): Date {
  return now.getTime() - marked.getTime() > RESEND_WINDOW_MS ? next : marked;
}

export async function markOpened(id: string, alreadyOpen: boolean): Promise<void> {
  await db.clientReport.update({ where: { id }, data: { opens: { increment: 1 }, ...(alreadyOpen ? {} : { openedAt: new Date() }) } });
}
