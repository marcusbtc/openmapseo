import "server-only";

import { z } from "zod";

import { readPreferences } from "@/features/alerts/rules";
import { alertsSummary, listAlerts, markRead, readAccountPreferences, saveAccountPreferences } from "@/features/alerts/service";
import { readKeyword } from "@/features/grid/model";
import { REPORT_LANGUAGES } from "@/features/reports/monthly";
import { PASSWORD_MAX, PASSWORD_MIN, readPassword } from "@/features/reports/lock";
import { buildRequestedReport, listAccountReports, reportLinks, reportSummary, setReportPassword, type ReportSummary } from "@/features/reports/monthly-store";
import type { FrequencyChoice, TrackingKind } from "@/features/tracking/model";
import { keywordSchedules, type KeywordSchedule } from "@/features/campaigns/store";
import { listTrackings, saveTracking, type TrackingView } from "@/features/tracking/store";
import { publicUrl } from "@/platform/config";

import { defineAction, type AccountAction } from "./action";
import { AccountApiError } from "./failures";
import { accountProfile, fail, idempotencyKey, isoDate, pageLimit, profileId, profileIdOf, unwrap } from "./shared";

const iso = (date: Date | null) => (date ? date.toISOString() : null);

export function reportView(report: ReportSummary, base: string) {
  const links = reportLinks(base, report.token);
  return { id: report.id, profileId: report.profileId, period: report.period, language: report.language, builtAt: iso(report.updatedAt), sentAt: iso(report.sentAt), sentTo: report.sentTo, openedAt: iso(report.openedAt), opens: report.opens, passwordProtected: report.passwordProtected, pageUrl: links.pagina, pdfUrl: links.pdf };
}

export const report = z.object({
  id: z.string(),
  profileId: z.string(),
  period: z.string().describe("Month of the report, YYYY-MM."),
  language: z.string(),
  builtAt: isoDate.nullable(),
  sentAt: isoDate.nullable(),
  sentTo: z.string().nullable().describe("Addresses the report was emailed to."),
  openedAt: isoDate.nullable(),
  opens: z.number(),
  passwordProtected: z.boolean().describe("true when the page and the PDF ask for a password."),
  pageUrl: z.string().describe("Public page a client opens without signing in."),
  pdfUrl: z.string(),
});

const listReports = defineAction({
  name: "list_reports",
  description: "Monthly client reports built so far, newest first, with the public page and PDF links, when each was sent and how many times it was opened.",
  scope: "read",
  method: "GET",
  path: "/reports",
  input: z.object({ profile_id: z.string().min(1).max(64).optional().describe("Only reports of this profile. Omit for every profile.") }),
  output: z.object({ reports: z.array(report) }),
  async run({ accountId }, args) {
    const [reports, base] = await Promise.all([listAccountReports(accountId, await profileIdOf(accountId, args)), publicUrl()]);
    return { reports: reports.map((item) => reportView(item, base)) };
  },
});

const buildReportAction = defineAction({
  name: "build_report",
  description: "Build or rebuild the monthly client report of a profile from the data already stored. Free. Building the same month again replaces the report and keeps its id and links. Returns the public page and PDF links; nothing is emailed.",
  scope: "write",
  method: "POST",
  path: "/reports",
  idempotency: "replay",
  input: z.object({
    profile_id: profileId,
    month: z.enum(["previous", "current"]).default("previous").describe("previous for last month, current for the month so far."),
    language: z.enum(REPORT_LANGUAGES).optional().describe("Report language. Omit to use the language of the profile's report schedule."),
    idempotency_key: idempotencyKey,
  }),
  output: report,
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const built = await buildRequestedReport({ accountId, perfilId: profile.id, quando: args.month === "current" ? "atual" : "anterior", idioma: args.language });
    if (!built) return fail("sem_perfil");
    return reportView(reportSummary(built), await publicUrl());
  },
});

const reportId = z.string().min(1).max(64).describe("Report id from list_reports.");

const reportLink = z.object({ id: z.string(), period: z.string(), passwordProtected: z.boolean().describe("true when the page and the PDF ask for a password."), pageUrl: z.string(), pdfUrl: z.string() });

function linkView(found: ReportSummary, base: string) {
  const view = reportView(found, base);
  return { id: view.id, period: view.period, passwordProtected: view.passwordProtected, pageUrl: view.pageUrl, pdfUrl: view.pdfUrl };
}

const getReportLink = defineAction({
  name: "get_report_link",
  description: "The public share link of one report: the page a client opens without signing in, and its PDF.",
  scope: "read",
  method: "GET",
  path: "/reports/{id}/link",
  input: z.object({ id: reportId }),
  output: reportLink,
  async run({ accountId }, args) {
    const found = (await listAccountReports(accountId)).find((r) => r.id === args.id);
    if (!found) return fail("nao_achou");
    return linkView(found, await publicUrl());
  },
});

const setReportPasswordAction = defineAction({
  name: "set_report_password",
  description: "Put a password on the public link of one report, or change it. The page and the PDF then ask for it before showing anything. Only a hash is stored, so the password cannot be read back. Free.",
  scope: "write",
  method: "POST",
  path: "/reports/{id}/password",
  input: z.object({ id: reportId, password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX).describe("What the client types to open the report.") }),
  output: reportLink,
  async run({ accountId }, args) {
    const password = readPassword(args.password);
    if (!password) throw new AccountApiError(400, "invalid_params", `password: Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`);
    const saved = await setReportPassword(accountId, String(args.id), password);
    if (!saved) return fail("nao_achou");
    return linkView(saved, await publicUrl());
  },
});

const clearReportPasswordAction = defineAction({
  name: "clear_report_password",
  description: "Remove the password from the public link of one report, so anyone with the link opens it again. Does nothing when the report has no password. Free.",
  scope: "write",
  method: "POST",
  path: "/reports/{id}/password/clear",
  input: z.object({ id: reportId }),
  output: reportLink,
  async run({ accountId }, args) {
    const saved = await setReportPassword(accountId, String(args.id), null);
    if (!saved) return fail("nao_achou");
    return linkView(saved, await publicUrl());
  },
});

const ALERT_KIND: Record<string, AlertKindName> = { avaliacao_negativa: "negative_review", avaliacao_nova: "new_review", ficha: "listing", posicao: "rank", suspensao: "suspension", recuperado: "recovered", campaign_balance: "campaign_balance", post_failed: "post_failed", protection: "protection" };
const ALERT_KIND_NAMES = ["negative_review", "new_review", "listing", "rank", "suspension", "recovered", "campaign_balance", "post_failed", "protection", "other"] as const;
type AlertKindName = (typeof ALERT_KIND_NAMES)[number];
const SEVERITY: Record<string, SeverityName> = { critico: "critical", alto: "high", info: "info" };
const SEVERITY_NAMES = ["critical", "high", "info"] as const;
type SeverityName = (typeof SEVERITY_NAMES)[number];
const LISTING_STATUS: Record<string, string> = { ok: "ok", suspensa: "suspended", desativada: "disabled", em_revisao: "in_review", verificar: "needs_verification", conflito: "conflict", desconhecida: "unknown" };

function alertDetail(detail: Record<string, unknown>): Record<string, unknown> {
  const status = (value: unknown) => (typeof value === "string" && Object.hasOwn(LISTING_STATUS, value) ? LISTING_STATUS[value] : value);
  const { texto, before, after, ...rest } = detail;
  return { ...rest, ...(before === undefined ? {} : { before: status(before) }), ...(after === undefined ? {} : { after: status(after) }), ...(texto === undefined ? {} : { text: texto }) };
}

const listAlertsAction = defineAction({
  name: "list_alerts",
  description: "Alerts raised for the account, newest first: negative or new reviews, listing changes, rank drops and suspensions, with where each was sent.",
  scope: "read",
  method: "GET",
  path: "/alerts",
  input: z.object({ limit: pageLimit }),
  output: z.object({
    last30Days: z.object({ total: z.number(), critical: z.number() }),
    alerts: z.array(
      z.object({
        id: z.string(),
        kind: z.enum(ALERT_KIND_NAMES),
        severity: z.enum(SEVERITY_NAMES),
        title: z.string(),
        detail: z.record(z.string(), z.unknown()).describe("What changed. The fields depend on kind: before and after for suspension, recovered and listing; author, rating and text for reviews; keyword, before and now for rank."),
        sentVia: z.array(z.string()).describe("Channels the alert went out on: email, whatsapp."),
        sendError: z.string().nullable(),
        read: z.boolean(),
        createdAt: isoDate,
      }),
    ),
  }),
  async run({ accountId }, args) {
    const [alerts, summary] = await Promise.all([listAlerts(accountId, Number(args.limit)), alertsSummary(accountId)]);
    return {
      last30Days: { total: summary.recentes, critical: summary.critical },
      alerts: alerts.map((a) => ({ id: a.id, kind: ALERT_KIND[a.kind] ?? "other", severity: SEVERITY[a.severity] ?? "info", title: a.title, detail: alertDetail(a.detail), sentVia: a.sentVia, sendError: a.sendError, read: a.read, createdAt: a.createdAt })),
    };
  },
});

const alertSettings = z.object({
  emailEnabled: z.boolean(),
  emailTo: z.array(z.string()).describe("Empty to email the account's users."),
  whatsappEnabled: z.boolean(),
  whatsappTo: z.array(z.string()),
  kinds: z.object({ negativeReview: z.boolean(), newReview: z.boolean(), listing: z.boolean(), rank: z.boolean(), suspension: z.boolean() }).describe("Which alerts are on."),
  negativeRating: z.number().describe("Reviews with this rating or lower count as negative."),
  rankDrop: z.number().describe("Positions lost in the grid that raise an alert."),
  language: z.string().nullable(),
});

function settingsView(p: Awaited<ReturnType<typeof readAccountPreferences>>) {
  return {
    emailEnabled: p.email.enabled,
    emailTo: p.email.to,
    whatsappEnabled: p.whatsapp.enabled,
    whatsappTo: p.whatsapp.to,
    kinds: { negativeReview: p.kinds.negativeReview, newReview: p.kinds.newReview, listing: p.kinds.listing, rank: p.kinds.rank, suspension: p.kinds.suspension },
    negativeRating: p.negativeRating,
    rankDrop: p.rankDrop,
    language: p.language,
  };
}

const getAlertSettings = defineAction({
  name: "get_alert_settings",
  description: "Alert settings of the account: channels, recipients, which kinds are on, the rating that counts as negative and the rank drop that raises an alert.",
  scope: "read",
  method: "GET",
  path: "/alerts/settings",
  input: z.object({}),
  output: alertSettings,
  async run({ accountId }) {
    return settingsView(await readAccountPreferences(accountId));
  },
});

const updateAlertSettings = defineAction({
  name: "update_alert_settings",
  description: "Change alert settings. Only the fields sent change. Free.",
  scope: "write",
  method: "POST",
  path: "/alerts/settings",
  input: z.object({
    email_enabled: z.boolean().optional(),
    email_to: z.array(z.string().email().max(200)).max(5).optional().describe("Leave empty to email the account's users."),
    whatsapp_enabled: z.boolean().optional(),
    whatsapp_to: z.array(z.string().min(10).max(20)).max(5).optional().describe("Phone numbers with country code."),
    negative_review: z.boolean().optional(),
    new_review: z.boolean().optional(),
    listing: z.boolean().optional(),
    rank: z.boolean().optional(),
    suspension: z.boolean().optional(),
    negative_rating: z.number().int().min(1).max(4).optional().describe("Reviews with this rating or lower count as negative."),
    rank_drop: z.number().int().min(1).max(20).optional().describe("Positions lost in the grid that raise an alert."),
    language: z.enum(REPORT_LANGUAGES).optional(),
  }),
  output: alertSettings,
  async run({ accountId }, args) {
    const current = await readAccountPreferences(accountId);
    const pick = <T>(value: unknown, fallback: T): T => (value === undefined ? fallback : (value as T));
    const next = readPreferences({
      email: { enabled: pick(args.email_enabled, current.email.enabled), to: pick(args.email_to, current.email.to) },
      whatsapp: { enabled: pick(args.whatsapp_enabled, current.whatsapp.enabled), to: pick(args.whatsapp_to, current.whatsapp.to) },
      kinds: {
        negativeReview: pick(args.negative_review, current.kinds.negativeReview),
        newReview: pick(args.new_review, current.kinds.newReview),
        listing: pick(args.listing, current.kinds.listing),
        rank: pick(args.rank, current.kinds.rank),
        suspension: pick(args.suspension, current.kinds.suspension),
      },
      negativeRating: pick(args.negative_rating, current.negativeRating),
      rankDrop: pick(args.rank_drop, current.rankDrop),
      language: pick(args.language, current.language),
    });
    unwrap(await saveAccountPreferences(accountId, next));
    return settingsView(next);
  },
});

const markAlertsRead = defineAction({
  name: "mark_alerts_read",
  description: "Mark every alert of the account as read. Free.",
  scope: "write",
  method: "POST",
  path: "/alerts/read",
  input: z.object({}),
  output: z.object({ ok: z.literal(true) }),
  async run({ accountId }) {
    await markRead(accountId);
    return { ok: true as const };
  },
});

const KINDS = { grid: "grade", health: "saude" } as const satisfies Record<string, TrackingKind>;
const FREQUENCIES = { weekly: "semanal", monthly: "mensal", off: "desligado" } as const satisfies Record<string, FrequencyChoice>;

const schedule = z.object({
  id: z.string(),
  kind: z.enum(["grid", "health"]),
  frequency: z.enum(["weekly", "biweekly", "monthly"]),
  keyword: z.string().nullable().describe("null for kind health."),
  size: z.number().nullable().describe("Pins per side. null for kind health."),
  active: z.boolean(),
  nextAt: isoDate.nullable(),
  lastAt: isoDate.nullable(),
  lastOk: z.boolean().nullable().describe("Whether the last run worked. null before the first run."),
});

function campaignScheduleView(s: KeywordSchedule) {
  return { id: s.campaignId, kind: "grid" as const, frequency: s.frequency, keyword: s.keyword, size: s.size, active: s.active, nextAt: iso(s.nextAt), lastAt: iso(s.lastAt), lastOk: s.status === "waiting" || s.status === "running" ? null : s.status === "ok" };
}

async function gridSchedules(accountId: string, profileId: string) {
  return (await keywordSchedules(accountId, profileId)).map(campaignScheduleView);
}

function trackingView(t: TrackingView) {
  return { id: t.id, kind: t.tipo === "grade" ? ("grid" as const) : ("health" as const), frequency: t.frequencia === "semanal" ? ("weekly" as const) : ("monthly" as const), keyword: t.palavra || null, size: t.tamanho || null, active: t.active, nextAt: iso(t.proximaEm), lastAt: iso(t.lastAt), lastOk: t.lastStatus === null ? null : t.lastStatus === "ok" };
}

const listTrackingSchedules = defineAction({
  name: "list_tracking_schedules",
  description: "Tracking schedules of a profile: health readings, and one entry per keyword of each grid campaign (id is the campaign id; list_campaigns has the shape, level and credits). They run by themselves and spend credits each time.",
  scope: "read",
  method: "GET",
  path: "/tracking",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: z.object({ id: z.string(), name: z.string() }), schedules: z.array(schedule) }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const [grids, health] = await Promise.all([gridSchedules(accountId, profile.id), listTrackings(accountId, profile.id, "saude")]);
    return { profile: { id: profile.id, name: profile.name }, schedules: [...grids, ...health.map(trackingView)] };
  },
});

const setTrackingSchedule = defineAction({
  name: "set_tracking_schedule",
  description: "Turn a tracking schedule on, change it or turn it off for a profile. Each scheduled run spends credits like run_grid or run_health, starting with a first run right away. kind grid saves a campaign with that one keyword at the standard level; use create_campaign for several keywords, another level, spacing or pins. Send frequency off to stop it. Send idempotency_key so a retry cannot start it twice.",
  idempotency: "replay",
  scope: "run",
  method: "POST",
  path: "/tracking",
  input: z.object({
    kind: z.enum(["grid", "health"]),
    frequency: z.enum(["weekly", "monthly", "off"]),
    keyword: z.string().min(1).max(80).optional().describe("Required for kind grid."),
    size: z.coerce.number().int().min(3).max(15).optional().describe("Pins per side for kind grid. Required to turn a grid schedule on."),
    profile_id: profileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ profile: z.object({ id: z.string(), name: z.string() }), schedules: z.array(schedule).describe("Schedules of this kind on the profile after the change.") }),
  async run({ accountId }, args) {
    const kind = KINDS[args.kind as keyof typeof KINDS];
    if (kind === "grade" && typeof args.keyword !== "string") throw new AccountApiError(400, "invalid_params", "keyword: Required for kind grid.");
    if (kind === "grade" && args.frequency !== "off" && typeof args.size !== "number") throw new AccountApiError(400, "invalid_params", "size: Required to turn a grid schedule on.");
    const profile = await accountProfile(accountId, args.profile_id);
    const keyword = kind === "grade" ? readKeyword(String(args.keyword)) : "";
    unwrap(await saveTracking(accountId, { type: kind, choice: FREQUENCIES[args.frequency as keyof typeof FREQUENCIES], palavra: keyword, tamanho: typeof args.size === "number" ? args.size : 0 }, new Date(), profile.id));
    const schedules = kind === "grade" ? await gridSchedules(accountId, profile.id) : (await listTrackings(accountId, profile.id, kind)).map(trackingView);
    return { profile: { id: profile.id, name: profile.name }, schedules };
  },
});

export const REPORT_ACTIONS: AccountAction[] = [listReports, buildReportAction, getReportLink, setReportPasswordAction, clearReportPasswordAction, listAlertsAction, getAlertSettings, updateAlertSettings, markAlertsRead, listTrackingSchedules, setTrackingSchedule];
