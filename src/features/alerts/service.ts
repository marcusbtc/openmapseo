import "server-only";

import { randomUUID } from "node:crypto";

import { translator } from "@/platform/i18n/translator";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { withConnection } from "@/platform/google-connection/connection";
import { get as getGoogle } from "@/platform/google-business";
import { isTokenFailure } from "@/platform/google-connection/types";

import { sendPaidEmails, type EmailOutcome } from "./email-charge";
import { guardListing, protectionView } from "./protected-listing";
import { detailJson, readDetail } from "./detail-json";
import { readSnapshot } from "./google";
import {
  emailSubject,
  compareSnapshots,
  htmlEmail,
  nextSnapshot,
  rankDropAlerts,
  newReviewAlerts,
  reviewIdOf,
  STATUSES,
  campaignBalanceAlert,
  postFailedAlert,
  type Alert,
  type CampaignBalanceNotice,
  type Listing,
  type StoredSnapshot,
  type RankReading,
  type Status,
} from "./rules";
import { readPreferences, enabledKind, type Preferences } from "./preferences";
import { publishErrorKey } from "@/features/posts/publish-errors";
import type { ReviewInput } from "@/platform/google-business/replies-api";
import { originalReviewText } from "@/platform/google-business/review-text";
import { forwardAlerts } from "@/features/webhooks/alerts-bridge";
import { reportJobError } from "@/platform/observability/jobs";
import { forEachLimited } from "@/platform/cron/pool";

const NETWORK = "GOOGLE_BUSINESS" as const;
export const ALERTS_ROUTE = "/app/alerts";

export async function readAccountPreferences(accountId: string): Promise<Preferences> {
  const l = await db.alertPreference.findUnique({ where: { accountId } });
  return readPreferences(l?.config ?? null);
}

export async function saveAccountPreferences(accountId: string, p: Preferences): Promise<void> {
  const config = JSON.parse(JSON.stringify(p));
  await db.alertPreference.upsert({ where: { accountId }, create: { accountId, config }, update: { config } });
}

async function emailRecipients(accountId: string, p: Preferences): Promise<string[]> {
  if (!p.email.enabled) return [];
  if (p.email.to.length) return p.email.to;
  return (await db.user.findMany({ where: { accountId, emailNotifications: true }, select: { email: true } })).map((u) => u.email);
}

function readStored(l: { profileCardJson: string; reviewsJson: string; status: string } | null): StoredSnapshot | null {
  if (!l) return null;
  let listing: Listing | null = null;
  let views: string[] | null = null;
  try {
    listing = JSON.parse(l.profileCardJson) as Listing | null;
  } catch {
    listing = null;
  }
  try {
    const v = JSON.parse(l.reviewsJson) as unknown;
    views = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
  } catch {
    views = null;
  }
  const status = (STATUSES as readonly string[]).includes(l.status) ? (l.status as Status) : "desconhecida";
  return { listing: listing, seenReviews: views, status: status };
}

type AlertChannel = "email";

const isChannel = (value: string): value is AlertChannel => value === "email";

export type AlertView = {
  id: string;
  profileId: string | null;
  kind: string;
  severity: string;
  title: string;
  detail: Record<string, unknown>;
  sentVia: AlertChannel[];
  sendError: string | null;
  read: boolean;
  createdAt: string;
};

export async function listAlerts(accountId: string, limit = 50): Promise<AlertView[]> {
  const rows = await db.profileAlert.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: limit });
  return rows.map((l) => ({
    id: l.id,
    profileId: l.profileId,
    kind: l.type,
    severity: l.severity,
    title: l.title,
    detail: readDetail(l.detailJson),
    sentVia: (l.sentVia ?? "").split(",").filter(isChannel),
    sendError: l.sendError,
    read: !!l.readAt,
    createdAt: l.createdAt.toISOString(),
  }));
}

export async function markRead(accountId: string): Promise<void> {
  await db.profileAlert.updateMany({ where: { accountId, readAt: null }, data: { readAt: new Date() } });
}

const NO_RECIPIENT = "none";

type SendResult = { channels: string[]; errors: string[]; charged: number };
export type TestResult = SendResult & { to: string | null };

function recordEmails(result: SendResult, email: EmailOutcome): void {
  if (email.sent) result.channels.push("email");
  result.errors.push(...email.errors);
  result.charged += email.charged;
}

type NewAlert = Alert & { profileId: string | null };
type StoredAlert = NewAlert & { id: string };

const KEY_MAX = 300;
const STORE_TRIES = 5;
const ofProfile = (profileId: string | null, alerts: readonly Alert[]): NewAlert[] => alerts.map((alert) => ({ ...alert, profileId }));
const isDuplicate = (error: unknown) => Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "P2002");

async function storeNew(accountId: string, alerts: readonly NewAlert[], tries = STORE_TRIES): Promise<StoredAlert[]> {
  const byKey = new Map(alerts.map((alert) => [alert.key.slice(0, KEY_MAX), alert]));
  const known = await db.profileAlert.findMany({ where: { accountId, key: { in: [...byKey.keys()] } }, select: { key: true } });
  for (const { key } of known) byKey.delete(key);
  if (!byKey.size) return [];
  const data = [...byKey].map(([key, a]) => ({ accountId, profileId: a.profileId, type: a.kind, severity: a.severity, title: a.title.slice(0, 300), detailJson: detailJson(a.detail), key }));
  try {
    const rows = await db.profileAlert.createManyAndReturn({ data, select: { id: true, key: true } });
    return rows.map(({ id, key }) => ({ ...byKey.get(key)!, id }));
  } catch (error) {
    if (tries > 1 && isDuplicate(error)) return storeNew(accountId, alerts, tries - 1);
    throw error;
  }
}

async function storeAndSend(accountId: string, p: Preferences, alerts: readonly NewAlert[]): Promise<{ newAlerts: number; sent: string[] }> {
  const stored = await storeNew(accountId, alerts);
  const delivery = await sendAlerts(accountId, p, stored);
  return { newAlerts: stored.length, sent: delivery.channels };
}

type SavedAlert = Alert & { id: string };
const chargeReference = (alerts: readonly SavedAlert[]): string => alerts.map(({ id }) => id).sort()[0];

async function sendAlerts(accountId: string, p: Preferences, alerts: SavedAlert[]): Promise<SendResult> {
  const r: SendResult = { channels: [], errors: [], charged: 0 };
  if (!alerts.length) return r;
  const emails = await emailRecipients(accountId, p);
  const base = await publicUrl().catch(() => "");
  const link = base ? `${base}${ALERTS_ROUTE}` : null;
  const t = translator(p.language, "alertas");
  await forwardAlerts(accountId, alerts, link);

  const email = await sendPaidEmails(accountId, emails, { subject: emailSubject(alerts, t), html: htmlEmail(alerts, link, t), reference: chargeReference(alerts) });
  recordEmails(r, email);
  await db.profileAlert.updateMany({
    where: { accountId, id: { in: alerts.map((a) => a.id) } },
    data: { sentVia: emails.length ? r.channels.join(",") : NO_RECIPIENT, sendError: r.errors.length ? r.errors.join(" | ").slice(0, 500) : null },
  });
  return r;
}

export type WatchResult = {
  profiles: number;
  attempted: number;
  checked: number;
  newAlerts: number;
  sent: string[];
  errors: string[];
  charged: number;
};

const PER_RUN = 8;
const UNSENT_AFTER_MS = 30 * 60_000;
const UNSENT_UNTIL_MS = 3 * 86_400_000;

const neverSent = (now: Date) => ({ sentVia: "", sendError: null, createdAt: { gte: new Date(now.getTime() - UNSENT_UNTIL_MS), lte: new Date(now.getTime() - UNSENT_AFTER_MS) } });

async function sendForgotten(accountId: string, p: Preferences, now: Date): Promise<SendResult> {
  const rows = await db.profileAlert.findMany({ where: { accountId, ...neverSent(now) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return sendAlerts(accountId, p, rows.map((row) => ({ id: row.id, key: row.key, kind: row.type as Alert["kind"], severity: row.severity as Alert["severity"], title: row.title, detail: readDetail(row.detailJson) })));
}

export async function watchAccount(accountId: string, now = new Date()): Promise<WatchResult> {
  const res: WatchResult = { profiles: 0, attempted: 0, checked: 0, newAlerts: 0, sent: [], errors: [], charged: 0 };
  const p = await readAccountPreferences(accountId);
  const forgotten = await sendForgotten(accountId, p, now);
  res.charged += forgotten.charged;
  res.errors.push(...forgotten.errors);
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!con?.validatedAt) return res;
  const allProfiles = await db.googleProfile.findMany({
    where: { accountId, active: true, googleLocation: { not: null } },
    select: { id: true, name: true, googleLocation: true },
    orderBy: [{ favorite: "desc" }, { createdAt: "asc" }],
  });
  res.profiles = allProfiles.length;
  if (!allProfiles.length) return res;
  const photos = await db.profileWatch.findMany({ where: { accountId, profileId: { in: allProfiles.map((x) => x.id) } } });
  const byProfile = new Map(photos.map((f) => [f.profileId, f]));
  const turn = (id: string) => byProfile.get(id)?.readAt.getTime() ?? -1;
  const profiles = [...allProfiles].sort((a, b) => turn(a.id) - turn(b.id)).slice(0, PER_RUN);
  const day = now.toISOString().slice(0, 10);
  const all: SavedAlert[] = [];

  for (const profile of profiles) {
    res.attempted += 1;
    let reading;
    try {
      reading = await withConnection(accountId, NETWORK, (c) => readSnapshot((url, api) => getGoogle(c.token, url, api), profile.googleLocation!, isTokenFailure));
    } catch (e) {
      res.errors.push(`${profile.name}: ${e instanceof Error ? e.message.slice(0, 160) : "falhou"}`);
      if (isTokenFailure(e)) break;
      continue;
    }
    const stored = byProfile.get(profile.id) ?? null;
    const before = readStored(stored);
    const nothing = !reading.snapshot.listing && reading.snapshot.status === "desconhecida" && !reading.snapshot.reviews;
    const error = reading.errors.length ? reading.errors.join(" | ").slice(0, 500) : null;
    if (error) res.errors.push(`${profile.name}: ${reading.errors.join("; ")}`);
    if (nothing) {
      if (stored) await db.profileWatch.update({ where: { id: stored.id }, data: { error, readAt: now } });
      continue;
    }
    res.checked += 1;
    const view = await protectionView(accountId, profile.id, before?.listing ?? null, stored?.readAt ?? null);
    const guarded = guardListing(before?.listing ?? null, reading.snapshot.listing, view, stored?.readAt ?? null);
    const alerts = compareSnapshots(profile.name, profile.id, before, { ...reading.snapshot, listing: guarded.compared }, p, day, translator(p.language, "alertas")).filter((a) => enabledKind(p, a.kind));
    const next = nextSnapshot(before, { ...reading.snapshot, listing: guarded.stored });
    const data = {
      profileCardJson: JSON.stringify(next.listing),
      reviewsJson: JSON.stringify(next.seenReviews),
      status: next.status,
      readAt: now,
      error,
    };
    all.push(...(await storeNew(accountId, ofProfile(profile.id, alerts))));
    await db.profileWatch.upsert({
      where: { accountId_profileId: { accountId, profileId: profile.id } },
      create: { accountId, profileId: profile.id, ...data },
      update: data,
    });
  }

  res.newAlerts = all.length;
  if (all.length) {
    const delivery = await sendAlerts(accountId, p, all);
    res.sent = delivery.channels;
    res.errors.push(...delivery.errors);
    res.charged += delivery.charged;
  }
  return res;
}

const ACCOUNTS_WATCHED_AT_ONCE = 3;

export async function watchAll(): Promise<{ contas: number; novos: number; errors: number }> {
  const [connected, waiting] = await Promise.all([
    db.connectedAccount.findMany({ where: { network: NETWORK, validatedAt: { not: null } }, select: { accountId: true } }),
    db.profileAlert.findMany({ where: neverSent(new Date()), distinct: ["accountId"], select: { accountId: true } }),
  ]);
  const accounts = [...new Set([...connected, ...waiting].map(({ accountId }) => accountId))];
  let newItems = 0;
  let errors = 0;
  await forEachLimited(accounts, ACCOUNTS_WATCHED_AT_ONCE, async (accountId) => {
    try {
      const r = await watchAccount(accountId);
      newItems += r.newAlerts;
      errors += r.errors.length;
    } catch (e) {
      errors += 1;
      await reportJobError("profile-alerts", e, { accountId });
    }
  });
  return { contas: accounts.length, novos: newItems, errors };
}

export async function alertRankDrop(accountId: string, profileId: string, readings: RankReading[], now = new Date()): Promise<{ newAlerts: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  if (!p.kinds.rank || !readings.length) return { newAlerts: 0, sent: [] };
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { name: true } });
  if (!profile) return { newAlerts: 0, sent: [] };
  const alerts = rankDropAlerts(profile.name, profileId, readings, p.rankDrop, now.toISOString().slice(0, 10), translator(p.language, "alertas"));
  return storeAndSend(accountId, p, ofProfile(profileId, alerts));
}

export type ProfileReviews = { profile: { id: string; name: string }; reviews: readonly ReviewInput[] };

function reviewAlerts({ profile, reviews }: ProfileReviews, p: Preferences): NewAlert[] {
  const parsed = reviews.map((r) => ({ id: reviewIdOf(r.id), author: r.author.slice(0, 80), rating: r.stars, text: originalReviewText(r.text).slice(0, 600), date: r.createdAt, answered: r.googleReply !== null }));
  return ofProfile(profile.id, newReviewAlerts(profile.name, profile.id, parsed, p, translator(p.language, "alertas")).filter((a) => enabledKind(p, a.kind)));
}

export async function alertNewReviews(accountId: string, found: readonly ProfileReviews[]): Promise<{ newAlerts: number; sent: string[] }> {
  if (!found.some(({ reviews }) => reviews.length)) return { newAlerts: 0, sent: [] };
  const p = await readAccountPreferences(accountId);
  return storeAndSend(accountId, p, found.flatMap((item) => reviewAlerts(item, p)));
}

export type { CampaignBalanceNotice };

export async function alertCampaignBalance(accountId: string, notice: CampaignBalanceNotice): Promise<{ newAlerts: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  const profile = await db.googleProfile.findFirst({ where: { id: notice.profileId, accountId }, select: { name: true } });
  const alert = campaignBalanceAlert(profile?.name ?? "", notice, translator(p.language, "alertas"));
  return storeAndSend(accountId, p, ofProfile(notice.profileId, [alert]));
}

export async function alertPostFailed(accountId: string, failure: { postId: string; title: string; code: string; detail: string | null }, now = new Date()): Promise<{ newAlerts: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  const reason = translator(p.language, "app.calendario")(`publishError.${publishErrorKey(failure.code)}`);
  const alert = postFailedAlert(failure, reason, translator(p.language, "alertas"), now);
  return storeAndSend(accountId, p, ofProfile(null, [alert]));
}

export type ProtectionNotice = {
  kind: "changed" | "restored" | "restoreFailed" | "cap" | "paused";
  profileId: string;
  key: string;
  values: Record<string, string | number>;
  fields?: string[];
  reason?: { code: string; detail: string | null };
  detail: Record<string, unknown>;
};

function protectionAlert(notice: ProtectionNotice, p: Preferences): NewAlert {
  const t = translator(p.language, "alertas");
  const fields = (notice.fields ?? []).map((f) => t(`protectionField.${f}`)).join(", ");
  const reason = notice.reason ? (notice.reason.detail ?? translator(p.language, "app.protection")(`error.${notice.reason.code}`)) : "";
  return {
    profileId: notice.profileId,
    kind: "protection",
    severity: notice.kind === "restored" ? "info" : "alto",
    title: t(`protection.${notice.kind}`, { ...notice.values, fields, reason }),
    detail: notice.detail,
    key: notice.key,
  };
}

export async function alertProtection(accountId: string, notices: readonly ProtectionNotice[]): Promise<{ newAlerts: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  return storeAndSend(accountId, p, notices.map((notice) => protectionAlert(notice, p)));
}

export async function sendTest(accountId: string): Promise<TestResult> {
  const p = await readAccountPreferences(accountId);
  const emails = await emailRecipients(accountId, p);
  const r: SendResult = { channels: [], errors: [], charged: 0 };
  const t = translator(p.language, "alertas");
  const sample: Alert[] = [{ kind: "avaliacao_negativa", severity: "alto", title: t("testTitle"), detail: { text: t("testBody") }, key: "teste" }];
  const base = await publicUrl().catch(() => "");
  const link = base ? `${base}${ALERTS_ROUTE}` : null;
  const email = await sendPaidEmails(accountId, emails.slice(0, 1), { subject: emailSubject(sample, t), html: htmlEmail(sample, link, t), reference: `test-${randomUUID()}` });
  recordEmails(r, email);
  return { ...r, to: emails[0] ?? null };
}

export async function alertsSummary(accountId: string, now = new Date()): Promise<{ recent: number; critical: number }> {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [recentItems, critical] = await Promise.all([
    db.profileAlert.count({ where: { accountId, createdAt: { gte: since } } }),
    db.profileAlert.count({ where: { accountId, createdAt: { gte: since }, severity: "critico" } }),
  ]);
  return { recent: recentItems, critical };
}
