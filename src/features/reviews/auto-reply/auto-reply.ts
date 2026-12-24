import "server-only";

import { paymentsHeld } from "@/features/billing/stripe/reversal-store";
import { textAi } from "@/platform/ai/saved";
import { db } from "@/platform/db/db";

import type { OwnContacts } from "./auto-reply-check";
import { AUTO_REPLY_PER_RUN, autoProgress, autoReplyStatus, oldestAnswered, replyWithinHours, type AutoProgress, type AutoReplyConditions, type AutoReplyStatus } from "./auto-reply-model";
import { standDown, WORKING } from "./auto-reply-rows";
import { storedFrequency, type AutoSyncFrequency } from "../sync/auto-sync-model";
import { bulkDraftPrice } from "../bulk-drafts";
import { locationsOf, type InboxProfile } from "../inbox/inbox";
import { releaseStale } from "../inbox/inbox-store";

const NETWORK = "GOOGLE_BUSINESS" as const;
const ACCESS_ERRORS = ["token", "permissao", "api_desligada"];

export type AutoReplySetting = { profileId: string; name: string; state: AutoReplyStatus; waiting: number };

export type AutoReplyOverview = { price: number; perRun: number; frequency: AutoSyncFrequency; withinHours: number | null; settings: AutoReplySetting[] };

export type AutoReplyTarget = {
  settingId: string;
  accountId: string;
  profile: InboxProfile;
  since: Date;
  credits: number;
  language: string;
  problem: string | null;
  contacts: OwnContacts;
};

export function freshReview(since: Date, now: Date) {
  const oldest = oldestAnswered(now);
  return { state: "none", autoState: null, googleReply: null, reviewedAt: { gte: since > oldest ? since : oldest } };
}

export async function googleConnected(accountId: string): Promise<boolean> {
  return (await db.connectedAccount.count({ where: { accountId, network: NETWORK, validatedAt: { not: null } } })) > 0;
}

async function canPay(accountId: string, price: number): Promise<boolean> {
  if (price === 0) return true;
  const [balance, held] = await Promise.all([db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }), paymentsHeld(db, accountId)]);
  return !held && (balance?.balance ?? 0) >= price;
}

async function deniedLocations(accountId: string, locations: readonly string[]): Promise<Set<string>> {
  const rows = await db.reviewSync.findMany({ where: { accountId, location: { in: [...locations] }, errorCode: { in: ACCESS_ERRORS } }, select: { location: true } });
  return new Set(rows.map((row) => row.location));
}

type OnSetting = { location: string; since: Date };

async function waitingReviews(accountId: string, settings: readonly OnSetting[], now: Date): Promise<(setting: OnSetting) => number> {
  if (!settings.length) return () => 0;
  const rows = await db.profileReview.findMany({
    where: { accountId, OR: settings.flatMap(({ location, since }) => [{ location, ...WORKING }, { location, ...freshReview(since, now) }]) },
    select: { location: true, reviewedAt: true },
  });
  return ({ location, since }) => rows.filter((row) => row.location === location && row.reviewedAt >= since).length;
}

export async function readAutoReplies(accountId: string, profiles: readonly InboxProfile[], now: Date = new Date()): Promise<AutoReplyOverview> {
  const price = bulkDraftPrice();
  const [stored, sync, connected, payable, denied] = await Promise.all([
    db.reviewAutoReply.findMany({ where: { accountId, profileId: { in: profiles.map((profile) => profile.id) } } }),
    db.reviewAutoSync.findUnique({ where: { accountId }, select: { frequency: true, lastError: true } }),
    googleConnected(accountId),
    canPay(accountId, price),
    deniedLocations(accountId, locationsOf(profiles, { profileId: null })),
  ]);
  const frequency = storedFrequency(sync?.frequency);
  const fetchWorks = connected && !(frequency !== "off" && sync?.lastError === "g_token");
  const byProfile = new Map(stored.map((row) => [row.profileId, row]));
  const on = profiles.flatMap((profile) => {
    const row = byProfile.get(profile.id);
    return row?.status === "on" ? [{ location: profile.location, since: row.enabledAt }] : [];
  });
  const waiting = await waitingReviews(accountId, on, now);
  const aiReady = (await textAi()) !== null;
  const settings = profiles.map((profile): AutoReplySetting => {
    const conditions: AutoReplyConditions = { price, canPay: payable, googleReady: fetchWorks && !denied.has(profile.location), aiReady };
    const state = autoReplyStatus(byProfile.get(profile.id) ?? null, conditions);
    return { profileId: profile.id, name: profile.name, state, waiting: state.status === "off" ? 0 : waiting({ location: profile.location, since: state.since }) };
  });
  return { price, perRun: AUTO_REPLY_PER_RUN, frequency, withinHours: replyWithinHours(frequency), settings };
}

export type TurnOnRequest = { language: string; expectedCredits: number };

export async function turnOnAutoReply(accountId: string, profile: InboxProfile, request: TurnOnRequest, now: Date = new Date()): Promise<{ ok: true } | { ok: false; codigo: "confirmar" }> {
  const credits = bulkDraftPrice();
  if (request.expectedCredits !== credits) return { ok: false, codigo: "confirmar" };
  const agreed = { credits, language: request.language, problem: null };
  await db.reviewAutoReply.upsert({ where: { accountId_profileId: { accountId, profileId: profile.id } }, create: { accountId, profileId: profile.id, enabledAt: now }, update: { profileId: profile.id } });
  await db.reviewAutoReply.updateMany({ where: { accountId, profileId: profile.id, status: "off" }, data: { status: "on", enabledAt: now, ...agreed } });
  await db.reviewAutoReply.updateMany({ where: { accountId, profileId: profile.id, status: "on" }, data: agreed });
  return { ok: true };
}

export async function turnOffAutoReply(accountId: string, profile: InboxProfile, now: Date = new Date()): Promise<void> {
  await db.reviewAutoReply.updateMany({ where: { accountId, profileId: profile.id }, data: { status: "off", problem: null } });
  await releaseStale(accountId, now);
  await standDownUnowned(accountId, await autoReplyTargets(accountId), now, { location: profile.location });
}

export async function autoReplyTargets(accountId: string): Promise<AutoReplyTarget[]> {
  const settings = await db.reviewAutoReply.findMany({ where: { accountId, status: "on" }, orderBy: [{ lastRunAt: { sort: "asc", nulls: "first" } }, { id: "asc" }] });
  if (!settings.length) return [];
  const profiles = await db.googleProfile.findMany({
    where: { accountId, active: true, id: { in: settings.map((setting) => setting.profileId) }, googleLocation: { not: null } },
    select: { id: true, name: true, googleLocation: true, phone: true },
  });
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  return settings.flatMap((setting) => {
    const profile = byId.get(setting.profileId);
    if (!profile?.googleLocation) return [];
    return [
      {
        settingId: setting.id,
        accountId,
        profile: { id: profile.id, name: profile.name, location: profile.googleLocation },
        since: setting.enabledAt,
        credits: setting.credits,
        language: setting.language,
        problem: setting.problem,
        contacts: { phone: profile.phone },
      },
    ];
  });
}

export async function standDownUnowned(accountId: string, targets: readonly AutoReplyTarget[], now: Date, within: { location?: string } = {}): Promise<number> {
  const owned = targets.map((target) => ({ location: target.profile.location, reviewedAt: { gte: target.since } }));
  return standDown(accountId, { ...within, ...(owned.length ? { NOT: { OR: owned } } : {}) }, "turned_off", now);
}

export async function stillOn(target: AutoReplyTarget, reviewedAt: Date): Promise<boolean> {
  const [settings, profiles] = await Promise.all([
    db.reviewAutoReply.count({ where: { id: target.settingId, status: "on", enabledAt: { lte: reviewedAt } } }),
    db.googleProfile.count({ where: { id: target.profile.id, accountId: target.accountId, active: true, googleLocation: target.profile.location } }),
  ]);
  return settings === 1 && profiles === 1;
}

export async function autoProgressOf(accountId: string, location: string | null): Promise<Map<string, AutoProgress>> {
  const rows = await db.profileReview.findMany({ where: { accountId, autoState: { not: null }, ...(location ? { location } : {}) }, select: { reviewName: true, autoState: true, autoReason: true, autoText: true, autoAt: true } });
  return new Map(rows.map((row) => [row.reviewName, autoProgress(row)]));
}
