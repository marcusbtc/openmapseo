import "server-only";

import { translator } from "@/platform/i18n/translator";
import { generalConfig, activeProvider, publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { sendEmail } from "@/platform/email";
import { withConnection } from "@/features/connections/accounts";
import { get as getGoogle } from "@/platform/google-business";
import { isTokenFailure } from "@/features/connections/types";

import { readSnapshot } from "./google";
import {
  emailSubject,
  compareSnapshots,
  htmlEmail,
  readPreferences,
  nextSnapshot,
  rankDropAlerts,
  newReviewAlerts,
  reviewIdOf,
  STATUSES,
  whatsappMessage,
  enabledKind,
  type Alert,
  type Listing,
  type StoredSnapshot,
  type RankReading,
  type Preferences,
  type Status,
} from "./rules";
import { sendWhatsapp, readConfig } from "./whatsapp";
import { publishErrorKey } from "@/features/posts/publish-errors";
import type { ReviewInput } from "@/features/reviews/machine";
import { originalReviewText } from "@/platform/google-business/review-text";
import { forwardAlerts } from "@/features/webhooks/alerts-bridge";
import { reportJobError } from "@/platform/observability/jobs";

const NETWORK = "GOOGLE_BUSINESS" as const;
export const ALERTS_ROUTE = "/app/alerts";

export async function readAccountPreferences(accountId: string): Promise<Preferences> {
  const l = await db.alertPreference.findUnique({ where: { accountId } });
  return readPreferences(l?.config ?? null);
}

export async function saveAccountPreferences(accountId: string, p: Preferences): Promise<{ ok: true } | { ok: false; codigo: "sem_whatsapp" }> {
  if (p.whatsapp.enabled && !p.whatsapp.to.length) return { ok: false, codigo: "sem_whatsapp" };
  await storePreferences(accountId, p);
  return { ok: true };
}

async function storePreferences(accountId: string, p: Preferences): Promise<void> {
  const config = JSON.parse(JSON.stringify(p));
  await db.alertPreference.upsert({ where: { accountId }, create: { accountId, config }, update: { config } });
}

async function destinations(accountId: string, p: Preferences): Promise<{ emails: string[]; phones: string[] }> {
  let emails: string[] = [];
  if (p.email.enabled) {
    emails = p.email.to;
    if (!emails.length) emails = (await db.user.findMany({ where: { accountId, emailNotifications: true }, select: { email: true } })).map((u) => u.email);
  }
  return { emails, phones: p.whatsapp.enabled ? p.whatsapp.to : [] };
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

export type AlertView = {
  id: string;
  kind: string;
  severity: string;
  title: string;
  detail: Record<string, unknown>;
  sentVia: string[];
  sendError: string | null;
  read: boolean;
  createdAt: string;
};

export async function listAlerts(accountId: string, limit = 50): Promise<AlertView[]> {
  const rows = await db.profileAlert.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: limit });
  return rows.map((l) => {
    let detail: Record<string, unknown> = {};
    try {
      detail = JSON.parse(l.detailJson) as Record<string, unknown>;
    } catch {
      detail = {};
    }
    return {
      id: l.id,
      kind: l.type,
      severity: l.severity,
      title: l.title,
      detail,
      sentVia: l.sentVia ? l.sentVia.split(",") : [],
      sendError: l.sendError,
      read: !!l.readAt,
      createdAt: l.createdAt.toISOString(),
    };
  });
}

export async function markRead(accountId: string): Promise<void> {
  await db.profileAlert.updateMany({ where: { accountId, readAt: null }, data: { readAt: new Date() } });
}

export type SendResult = { channels: string[]; errors: string[] };

async function storeNew(accountId: string, profileId: string | null, alerts: Alert[]): Promise<Array<Alert & { id: string }>> {
  const newItems: Array<Alert & { id: string }> = [];
  for (const a of alerts) {
    const ja = await db.profileAlert.findUnique({ where: { accountId_key: { accountId, key: a.key } }, select: { id: true } });
    if (ja) continue;
    try {
      const l = await db.profileAlert.create({
        data: { accountId, profileId, type: a.kind, severity: a.severity, title: a.title.slice(0, 300), detailJson: JSON.stringify(a.detail).slice(0, 8000), key: a.key.slice(0, 300) },
        select: { id: true },
      });
      newItems.push({ ...a, id: l.id });
    } catch {
    }
  }
  return newItems;
}

async function sendAlerts(accountId: string, p: Preferences, alerts: Array<Alert & { id: string }>): Promise<SendResult> {
  const r: SendResult = { channels: [], errors: [] };
  if (!alerts.length) return r;
  const { emails, phones } = await destinations(accountId, p);
  const [{ systemName }, base] = await Promise.all([generalConfig(), publicUrl().catch(() => "")]);
  const link = base ? `${base}${ALERTS_ROUTE}` : null;
  const t = translator(p.language, "alertas");
  await forwardAlerts(accountId, alerts, link);

  if (emails.length) {
    let was = 0;
    for (const e of emails) {
      try {
        await sendEmail(e, emailSubject(alerts, t), htmlEmail(alerts, link, t), { requireProvider: true });
        was += 1;
      } catch (err) {
        r.errors.push(`e-mail para ${e}: ${err instanceof Error ? err.message.slice(0, 160) : "falhou"}`);
      }
    }
    if (was) r.channels.push("email");
  }
  if (phones.length) {
    const cfg = readConfig((await activeProvider("whatsapp"))?.values);
    if (!cfg) r.errors.push("WhatsApp: ligue a Evolution API em Ajustes → Sistema → WhatsApp.");
    else {
      let was = 0;
      const text = whatsappMessage(systemName, alerts, link, t);
      for (const n of phones) {
        try {
          await sendWhatsapp(fetch, cfg, n, text);
          was += 1;
        } catch (err) {
          r.errors.push(`WhatsApp: ${err instanceof Error ? err.message.slice(0, 160) : "falhou"}`);
        }
      }
      if (was) r.channels.push("whatsapp");
    }
  }
  await db.profileAlert.updateMany({
    where: { accountId, id: { in: alerts.map((a) => a.id) } },
    data: { sentVia: r.channels.join(","), sendError: r.errors.length ? r.errors.join(" | ").slice(0, 500) : null },
  });
  return r;
}

export type WatchResult = {
  perfis: number;
  tentados: number;
  lidos: number;
  novos: number;
  sent: string[];
  errors: string[];
};

const PER_RUN = 8;

export async function watchAccount(accountId: string, now = new Date()): Promise<WatchResult> {
  const res: WatchResult = { perfis: 0, tentados: 0, lidos: 0, novos: 0, sent: [], errors: [] };
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!con?.validatedAt) return res;
  const allProfiles = await db.googleProfile.findMany({
    where: { accountId, active: true, googleLocation: { not: null } },
    select: { id: true, name: true, googleLocation: true },
    orderBy: [{ favorite: "desc" }, { createdAt: "asc" }],
  });
  res.perfis = allProfiles.length;
  if (!allProfiles.length) return res;
  const photos = await db.profileWatch.findMany({ where: { accountId, profileId: { in: allProfiles.map((x) => x.id) } } });
  const byProfile = new Map(photos.map((f) => [f.profileId, f]));
  const turn = (id: string) => byProfile.get(id)?.readAt.getTime() ?? -1;
  const profiles = [...allProfiles].sort((a, b) => turn(a.id) - turn(b.id)).slice(0, PER_RUN);
  const p = await readAccountPreferences(accountId);
  const day = now.toISOString().slice(0, 10);
  const all: Array<Alert & { id: string }> = [];

  for (const profile of profiles) {
    res.tentados += 1;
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
    res.lidos += 1;
    const alerts = compareSnapshots(profile.name, profile.id, before, reading.snapshot, p, day, translator(p.language, "alertas")).filter((a) => enabledKind(p, a.kind));
    const prox = nextSnapshot(before, reading.snapshot);
    const data = {
      profileCardJson: JSON.stringify(prox.listing),
      reviewsJson: JSON.stringify(prox.seenReviews),
      status: prox.status,
      readAt: now,
      error,
    };
    await db.profileWatch.upsert({
      where: { accountId_profileId: { accountId, profileId: profile.id } },
      create: { accountId, profileId: profile.id, ...data },
      update: data,
    });
    all.push(...(await storeNew(accountId, profile.id, alerts)));
  }

  res.novos = all.length;
  if (all.length) {
    const delivery = await sendAlerts(accountId, p, all);
    res.sent = delivery.channels;
    res.errors.push(...delivery.errors);
  }
  return res;
}

export async function watchAll(): Promise<{ contas: number; novos: number; errors: number }> {
  const accounts = await db.connectedAccount.findMany({ where: { network: NETWORK, validatedAt: { not: null } }, select: { accountId: true } });
  let newItems = 0;
  let errors = 0;
  for (const c of accounts) {
    try {
      const r = await watchAccount(c.accountId);
      newItems += r.novos;
      errors += r.errors.length;
    } catch (e) {
      errors += 1;
      await reportJobError("profile-alerts", e, { accountId: c.accountId });
    }
  }
  return { contas: accounts.length, novos: newItems, errors };
}

export async function alertRankDrop(accountId: string, profileId: string, readings: RankReading[], now = new Date()): Promise<{ novos: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  if (!p.kinds.rank || !readings.length) return { novos: 0, sent: [] };
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { name: true } });
  if (!profile) return { novos: 0, sent: [] };
  const alerts = rankDropAlerts(profile.name, profileId, readings, p.rankDrop, now.toISOString().slice(0, 10), translator(p.language, "alertas"));
  const newItems = await storeNew(accountId, profileId, alerts);
  const delivery = await sendAlerts(accountId, p, newItems);
  return { novos: newItems.length, sent: delivery.channels };
}

export async function alertNewReviews(accountId: string, profile: { id: string; name: string }, reviews: readonly ReviewInput[]): Promise<{ novos: number; sent: string[] }> {
  if (!reviews.length) return { novos: 0, sent: [] };
  const p = await readAccountPreferences(accountId);
  const parsed = reviews.map((r) => ({ id: reviewIdOf(r.id), author: r.autor.slice(0, 80), rating: r.estrelas, text: originalReviewText(r.texto).slice(0, 600), date: r.criadaEm, answered: r.respostaGoogle !== null }));
  const alerts = newReviewAlerts(profile.name, profile.id, parsed, p, translator(p.language, "alertas")).filter((a) => enabledKind(p, a.kind));
  const newItems = await storeNew(accountId, profile.id, alerts);
  const delivery = await sendAlerts(accountId, p, newItems);
  return { novos: newItems.length, sent: delivery.channels };
}

export type CampaignBalanceNotice = { campaignId: string; profileId: string; keywords: string[]; needed: number; balance: number; slotAt: Date };

export async function alertCampaignBalance(accountId: string, notice: CampaignBalanceNotice): Promise<{ novos: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  const profile = await db.googleProfile.findFirst({ where: { id: notice.profileId, accountId }, select: { name: true } });
  const t = translator(p.language, "alertas");
  const alert: Alert = {
    kind: "campaign_balance",
    severity: "alto",
    title: t("campaignBalance", { name: profile?.name ?? "", n: notice.keywords.length, needed: notice.needed, balance: notice.balance }),
    detail: { campaignId: notice.campaignId, keywords: notice.keywords.slice(0, 20), needed: notice.needed, balance: notice.balance, slotAt: notice.slotAt.toISOString() },
    key: `campaign_balance:${notice.campaignId}:${notice.slotAt.getTime().toString(36)}`,
  };
  const newItems = await storeNew(accountId, notice.profileId, [alert]);
  const delivery = await sendAlerts(accountId, p, newItems);
  return { novos: newItems.length, sent: delivery.channels };
}

export async function alertPostFailed(accountId: string, failure: { postId: string; title: string; code: string; detail: string | null }, now = new Date()): Promise<{ novos: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  const reason = translator(p.language, "app.calendario")(`publishError.${publishErrorKey(failure.code)}`);
  const alert: Alert = {
    kind: "post_failed",
    severity: "alto",
    title: translator(p.language, "alertas")("postFailed", { title: failure.title.slice(0, 80), reason }),
    detail: { postId: failure.postId, code: failure.code, ...(failure.detail ? { text: failure.detail } : {}) },
    key: `post-failed:${failure.postId}:${now.getTime()}`,
  };
  const newItems = await storeNew(accountId, null, [alert]);
  const delivery = await sendAlerts(accountId, p, newItems);
  return { novos: newItems.length, sent: delivery.channels };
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

export async function alertProtection(accountId: string, notice: ProtectionNotice): Promise<{ novos: number; sent: string[] }> {
  const p = await readAccountPreferences(accountId);
  const t = translator(p.language, "alertas");
  const fields = (notice.fields ?? []).map((f) => t(`protectionField.${f}`)).join(", ");
  const reason = notice.reason ? (notice.reason.detail ?? translator(p.language, "app.protection")(`error.${notice.reason.code}`)) : "";
  const alert: Alert = {
    kind: "protection",
    severity: notice.kind === "restored" ? "info" : "alto",
    title: t(`protection.${notice.kind}`, { ...notice.values, fields, reason }),
    detail: notice.detail,
    key: notice.key,
  };
  const newItems = await storeNew(accountId, notice.profileId, [alert]);
  const delivery = await sendAlerts(accountId, p, newItems);
  return { novos: newItems.length, sent: delivery.channels };
}

export async function sendTest(accountId: string): Promise<SendResult> {
  const p = await readAccountPreferences(accountId);
  const { emails, phones } = await destinations(accountId, p);
  const r: SendResult = { channels: [], errors: [] };
  const t = translator(p.language, "alertas");
  const sample: Alert[] = [{ kind: "avaliacao_negativa", severity: "alto", title: t("testTitle"), detail: { texto: t("testBody") }, key: "teste" }];
  const [{ systemName }, base] = await Promise.all([generalConfig(), publicUrl().catch(() => "")]);
  const link = base ? `${base}${ALERTS_ROUTE}` : null;
  if (emails.length) {
    try {
      await sendEmail(emails[0], emailSubject(sample, t), htmlEmail(sample, link, t), { requireProvider: true });
      r.channels.push("email");
    } catch (e) {
      r.errors.push(`e-mail: ${e instanceof Error ? e.message.slice(0, 160) : "falhou"}`);
    }
  }
  if (phones.length) {
    const cfg = readConfig((await activeProvider("whatsapp"))?.values);
    if (!cfg) r.errors.push("WhatsApp: ligue a Evolution API em Ajustes → Sistema → WhatsApp.");
    else
      try {
        await sendWhatsapp(fetch, cfg, phones[0], whatsappMessage(systemName, sample, link, t));
        r.channels.push("whatsapp");
      } catch (e) {
        r.errors.push(`WhatsApp: ${e instanceof Error ? e.message.slice(0, 160) : "falhou"}`);
      }
  }
  return r;
}

export async function alertsSummary(accountId: string, now = new Date()): Promise<{ recentes: number; critical: number }> {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [recentItems, critical] = await Promise.all([
    db.profileAlert.count({ where: { accountId, createdAt: { gte: since } } }),
    db.profileAlert.count({ where: { accountId, createdAt: { gte: since }, severity: "critico" } }),
  ]);
  return { recentes: recentItems, critical };
}
