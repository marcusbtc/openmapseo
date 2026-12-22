import "server-only";

import { withConnection } from "@/features/connections/accounts";
import { ConnectionError, isTokenFailure } from "@/features/connections/types";
import { paymentsHeld } from "@/features/billing/stripe/reversal-store";
import { decideSpend, LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import { quote, type PriceItem } from "@/features/gbp/prices";
import type { ProtectionNotice } from "@/features/alerts/service";
import { db } from "@/platform/db/db";
import { fieldKey, type FieldValues, type ProtectedField } from "@/platform/google-business/location-fields";
import { LocationFieldsError, locationFieldsClient, type LiveProfile, type LocationFieldsClient, type LocationFieldsErrorCode } from "@/platform/google-business/location-fields-api";
import { reportJobError } from "@/platform/observability/jobs";

import {
  approvedFrom,
  CHECK_EVERY_MS,
  CLAIM_MS,
  differences,
  isField,
  nextPeriod,
  OPEN_CHANGE,
  priceItemFor,
  readApproved,
  readJson,
  restoresLeft,
  upgradeCost,
  utcDay,
  type ChangeSource,
  type ChangeStatus,
  type ProtectionStatus,
} from "./model";

const NETWORK = "GOOGLE_BUSINESS" as const;
const MAX_AUTO_ATTEMPTS = 3;
const CHECK_NOW_WAIT_MS = 60_000;

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export type GoogleRunner = <T>(accountId: string, location: string, run: (client: LocationFieldsClient) => Promise<T>) => Promise<T>;

export type ProtectionDeps = {
  now: () => Date;
  google: GoogleRunner;
  notify: (accountId: string, notice: ProtectionNotice) => Promise<void>;
};

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocationFieldsError && e.code === "token");

export function liveDeps(): ProtectionDeps {
  return {
    now: () => new Date(),
    google: (accountId, location, run) => withConnection(accountId, NETWORK, (con) => run(locationFieldsClient({ token: con.token, location })), droppedOnGoogle),
    async notify(accountId, notice) {
      const { alertProtection } = await import("@/features/alerts/service");
      await alertProtection(accountId, notice);
    },
  };
}

export type GoogleProblemCode = LocationFieldsErrorCode;
export type GoogleProblem = { code: GoogleProblemCode; detail: string | null };

export function problemOf(e: unknown): GoogleProblem {
  if (e instanceof LocationFieldsError) return { code: e.code, detail: e.detail };
  if (isTokenFailure(e) || e instanceof ConnectionError) return { code: "token", detail: null };
  return { code: "indisponivel", detail: null };
}

type ManagedProfile = { id: string; name: string; city: string | null; googleLocation: string };

async function googleReady(accountId: string): Promise<boolean> {
  const row = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  return Boolean(row?.validatedAt);
}

export async function managedProfiles(accountId: string): Promise<ManagedProfile[]> {
  const rows = await db.googleProfile.findMany({
    where: { accountId, active: true, googleLocation: { not: null } },
    orderBy: [{ favorite: "desc" }, { createdAt: "asc" }],
    select: { id: true, name: true, city: true, googleLocation: true },
  });
  return rows.filter((r): r is ManagedProfile => typeof r.googleLocation === "string");
}

async function managedProfile(accountId: string, profileId: string): Promise<ManagedProfile | null> {
  const row = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true, googleLocation: { not: null } }, select: { id: true, name: true, city: true, googleLocation: true } });
  return row?.googleLocation ? (row as ManagedProfile) : null;
}

type Spent = { ok: true; charged: number } | { ok: false; balance: number; needed: number };

async function spendIn(tx: Tx, accountId: string, item: PriceItem, credits: number, reference: string): Promise<Spent> {
  const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
  const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference } } });
  const decision = decideSpend({ balance: balanceRow.balance, referenceExists: Boolean(existing), credits, held: await paymentsHeld(tx, accountId) });
  if (decision.kind === "insuficiente") return { ok: false, balance: decision.balance, needed: decision.requested };
  if (decision.kind === "ja_lancado" || decision.credits <= 0) return { ok: true, charged: 0 };
  await tx.creditBalance.update({ where: { accountId }, data: { balance: decision.balanceAfter } });
  await tx.creditMovement.create({ data: { accountId, type: "gasto", credits: -decision.credits, item, reference, balanceAfter: decision.balanceAfter } });
  return { ok: true, charged: decision.credits };
}

export type ProtectionSummary = {
  profileId: string;
  name: string;
  city: string | null;
  status: ProtectionStatus | "none";
  pauseReason: string | null;
  autoRestore: boolean;
  checkedAt: Date | null;
  checkError: string | null;
  openChanges: number;
  monthlyCredits: number;
  paidThrough: Date | null;
  approvedAt: Date | null;
};

export type ProtectionOverview = { connected: boolean; profiles: ProtectionSummary[] };

export async function protectionOverview(accountId: string, visible: readonly string[] | null = null): Promise<ProtectionOverview> {
  const [connected, profiles] = await Promise.all([googleReady(accountId), managedProfiles(accountId)]);
  const shown = visible ? profiles.filter((p) => visible.includes(p.id)) : profiles;
  const ids = shown.map((p) => p.id);
  const [rows, open] = await Promise.all([
    db.profileProtection.findMany({ where: { accountId, profileId: { in: ids } } }),
    db.profileChange.groupBy({ by: ["profileId"], where: { accountId, profileId: { in: ids }, status: { in: [...OPEN_CHANGE, "restoring", "keeping"] }, protection: { status: { not: "off" } } }, _count: { _all: true } }),
  ]);
  const byProfile = new Map(rows.map((r) => [r.profileId, r]));
  const openBy = new Map(open.map((o) => [o.profileId, o._count._all]));
  return {
    connected,
    profiles: shown.map((p) => {
      const r = byProfile.get(p.id);
      const status = (r?.status ?? "none") as ProtectionStatus | "none";
      return {
        profileId: p.id,
        name: p.name,
        city: p.city,
        status,
        pauseReason: r?.pauseReason ?? null,
        autoRestore: r?.autoRestore ?? false,
        checkedAt: r?.checkedAt ?? null,
        checkError: r?.checkError ?? null,
        openChanges: status === "off" || status === "none" ? 0 : (openBy.get(p.id) ?? 0),
        monthlyCredits: quote(priceItemFor(r?.autoRestore ?? false)),
        paidThrough: r?.paidThrough ?? null,
        approvedAt: r?.approvedAt ?? null,
      };
    }),
  };
}

export type ChangeView = {
  id: string;
  profileId: string;
  field: ProtectedField;
  source: ChangeSource;
  before: unknown;
  after: unknown;
  status: ChangeStatus;
  attempts: number;
  errorCode: string | null;
  errorText: string | null;
  resolvedBy: string | null;
  detectedAt: Date;
  resolvedAt: Date | null;
};

function changeView(c: { id: string; profileId: string; field: string; source: string; beforeJson: string; afterJson: string; status: string; attempts: number; errorCode: string | null; errorText: string | null; resolvedBy: string | null; detectedAt: Date; resolvedAt: Date | null }): ChangeView | null {
  if (!isField(c.field)) return null;
  return {
    id: c.id,
    profileId: c.profileId,
    field: c.field,
    source: c.source === "google" ? "google" : "manager",
    before: readJson(c.beforeJson),
    after: readJson(c.afterJson),
    status: c.status as ChangeStatus,
    attempts: c.attempts,
    errorCode: c.errorCode,
    errorText: c.errorText,
    resolvedBy: c.resolvedBy,
    detectedAt: c.detectedAt,
    resolvedAt: c.resolvedAt,
  };
}

export async function listChanges(accountId: string, filter: { profileId?: string; open?: boolean; limit?: number; visible?: readonly string[] | null }): Promise<ChangeView[]> {
  const profileFilter = filter.profileId ? { profileId: filter.profileId } : filter.visible ? { profileId: { in: [...filter.visible] } } : {};
  const rows = await db.profileChange.findMany({
    where: { accountId, ...profileFilter, ...(filter.open ? { status: { in: [...OPEN_CHANGE, "restoring", "keeping"] }, protection: { status: { not: "off" } } } : {}) },
    orderBy: { detectedAt: "desc" },
    take: filter.limit ?? 50,
  });
  return rows.map(changeView).filter((c): c is ChangeView => c !== null);
}

export type ProtectionDetail = { profile: ManagedProfile; summary: ProtectionSummary; approved: FieldValues; open: ChangeView[]; history: ChangeView[]; balance: number };

export async function protectionDetail(accountId: string, profileId: string): Promise<ProtectionDetail | null> {
  const profile = await managedProfile(accountId, profileId);
  if (!profile) return null;
  const [overview, row, open, history, balance] = await Promise.all([
    protectionOverview(accountId, [profileId]),
    db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } }),
    listChanges(accountId, { profileId, open: true }),
    db.profileChange.findMany({ where: { accountId, profileId, status: { in: ["restored", "kept", "cleared"] } }, orderBy: { updatedAt: "desc" }, take: 20 }),
    db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
  ]);
  const summary = overview.profiles[0];
  if (!summary) return null;
  return {
    profile,
    summary,
    approved: row ? readApproved(row.approvedJson) : {},
    open: summary.status === "off" ? [] : open,
    history: history.map(changeView).filter((c): c is ChangeView => c !== null),
    balance: balance?.balance ?? 0,
  };
}

export type EnableResult =
  | { ok: true; charged: number; paidThrough: Date | null; already: boolean; autoRestore: boolean }
  | { ok: false; code: "no_profile" | "no_google" | "balance"; balance?: number; needed?: number }
  | { ok: false; code: GoogleProblemCode; detail: string | null };

export async function enableProtection(accountId: string, profileId: string, options: { autoRestore: boolean }, deps: ProtectionDeps = liveDeps()): Promise<EnableResult> {
  const profile = await managedProfile(accountId, profileId);
  if (!profile) return { ok: false, code: "no_profile" };
  const current = await db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { status: true } });
  if (current?.status === "on") return setAutoRestore(accountId, profileId, options.autoRestore, deps);
  if (!(await googleReady(accountId))) return { ok: false, code: "no_google" };
  let live: LiveProfile;
  try {
    live = await deps.google(accountId, profile.googleLocation, (c) => c.read());
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
  const now = deps.now();
  const approvedJson = JSON.stringify(approvedFrom(live));
  return db.$transaction(async (tx): Promise<EnableResult> => {
    await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
    if (row?.status === "on") return { ok: true, charged: 0, paidThrough: row.paidThrough, already: true, autoRestore: row.autoRestore };
    const period = nextPeriod(profileId, row?.paidThrough ?? null, now, false);
    let charged = 0;
    let billing: { periodStart?: Date; paidThrough?: Date; periodItem?: string; periodCredits?: number } = {};
    if (period) {
      const item = priceItemFor(options.autoRestore);
      const credits = quote(item);
      const spent = await spendIn(tx, accountId, item, credits, period.reference);
      if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance, needed: spent.needed };
      charged = spent.charged;
      billing = { periodStart: period.start, paidThrough: period.end, periodItem: item, periodCredits: credits };
    } else if (row && options.autoRestore) {
      const extra = upgradeCost(true, row.periodCredits, row.periodItem);
      if (extra > 0) {
        const spent = await spendIn(tx, accountId, "protecaoMes", extra, `protection:${profileId}:${row.periodStart?.toISOString() ?? "period"}:auto`);
        if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance, needed: spent.needed };
        charged = spent.charged;
      }
      billing = { periodItem: "protecaoMes", periodCredits: row.periodCredits + extra };
    }
    const data = { status: "on", pauseReason: null, autoRestore: options.autoRestore, approvedJson, approvedAt: now, checkedAt: now, checkError: null, claimedUntil: null, ...billing };
    const saved = await tx.profileProtection.upsert({ where: { accountId_profileId: { accountId, profileId } }, create: { accountId, profileId, ...data }, update: data });
    await tx.profileChange.updateMany({ where: { protectionId: saved.id, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
    return { ok: true, charged, paidThrough: saved.paidThrough, already: false, autoRestore: saved.autoRestore };
  });
}

export async function setAutoRestore(accountId: string, profileId: string, on: boolean, deps: Pick<ProtectionDeps, "now"> = liveDeps()): Promise<EnableResult> {
  const profile = await managedProfile(accountId, profileId);
  if (!profile) return { ok: false, code: "no_profile" };
  return db.$transaction(async (tx): Promise<EnableResult> => {
    await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
    if (!row) return { ok: false, code: "no_profile" };
    let charged = 0;
    let billing: { periodItem?: string; periodCredits?: number } = {};
    const paid = row.paidThrough !== null && row.paidThrough.getTime() > deps.now().getTime();
    if (on && row.status === "on" && paid) {
      const extra = upgradeCost(true, row.periodCredits, row.periodItem);
      if (extra > 0) {
        const spent = await spendIn(tx, accountId, "protecaoMes", extra, `protection:${profileId}:${row.periodStart?.toISOString() ?? "period"}:auto`);
        if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance, needed: spent.needed };
        charged = spent.charged;
      }
      billing = { periodItem: "protecaoMes", periodCredits: row.periodCredits + extra };
    }
    const saved = await tx.profileProtection.update({ where: { id: row.id }, data: { autoRestore: on, ...billing } });
    return { ok: true, charged, paidThrough: saved.paidThrough, already: row.autoRestore === on, autoRestore: on };
  });
}

export async function disableProtection(accountId: string, profileId: string): Promise<{ ok: true } | { ok: false; code: "no_profile" }> {
  const done = await db.profileProtection.updateMany({ where: { accountId, profileId }, data: { status: "off", pauseReason: null, claimedUntil: null } });
  return done.count ? { ok: true } : { ok: false, code: "no_profile" };
}

export type ActResult = { ok: true; status: ChangeStatus; patched: boolean } | { ok: false; code: "not_found" | "busy" | "off" } | { ok: false; code: GoogleProblemCode; detail: string | null };

async function changeWithProtection(accountId: string, changeId: string) {
  return db.profileChange.findFirst({ where: { id: changeId, accountId }, include: { protection: { select: { id: true, status: true, profileId: true, approvedJson: true } } } });
}

function finishedAnswer(status: string): ActResult {
  if (status === "restored" || status === "kept" || status === "cleared") return { ok: true, status: status as ChangeStatus, patched: false };
  return { ok: false, code: "busy" };
}

export async function restoreChange(accountId: string, changeId: string, by: "owner" | "auto" | "api" = "owner", deps: ProtectionDeps = liveDeps()): Promise<ActResult> {
  const found = await changeWithProtection(accountId, changeId);
  if (!found || !isField(found.field)) return { ok: false, code: "not_found" };
  if (found.protection.status === "off") return { ok: false, code: "off" };
  const claimed = await db.profileChange.updateMany({ where: { id: found.id, status: { in: [...OPEN_CHANGE] } }, data: { status: "restoring", attempts: { increment: 1 } } });
  if (claimed.count !== 1) {
    const now = await db.profileChange.findUnique({ where: { id: found.id }, select: { status: true } });
    return finishedAnswer(now?.status ?? "cleared");
  }
  const field = found.field;
  const profile = await managedProfile(accountId, found.profileId);
  const wanted = readApproved(found.protection.approvedJson)[field] ?? null;
  try {
    if (!profile) throw new LocationFieldsError("nao_encontrado");
    const patched = await deps.google(accountId, profile.googleLocation, async (client) => {
      const live = await client.read();
      if (!differences({ [field]: wanted }, live).some((d) => d.field === field)) return false;
      await client.write(field, wanted, live.values[field] ?? null);
      return true;
    });
    await db.profileChange.update({ where: { id: found.id }, data: { status: "restored", resolvedAt: deps.now(), resolvedBy: by, errorCode: null, errorText: null } });
    return { ok: true, status: "restored", patched };
  } catch (e) {
    const problem = problemOf(e);
    await db.profileChange.update({ where: { id: found.id }, data: { status: "failed", errorCode: problem.code, errorText: problem.detail } });
    return { ok: false, ...problem };
  }
}

export async function keepChange(accountId: string, changeId: string, by: "owner" | "api" = "owner", deps: ProtectionDeps = liveDeps()): Promise<ActResult> {
  const found = await changeWithProtection(accountId, changeId);
  if (!found || !isField(found.field)) return { ok: false, code: "not_found" };
  if (found.protection.status === "off") return { ok: false, code: "off" };
  const claimed = await db.profileChange.updateMany({ where: { id: found.id, status: { in: [...OPEN_CHANGE] } }, data: { status: "keeping" } });
  if (claimed.count !== 1) {
    const now = await db.profileChange.findUnique({ where: { id: found.id }, select: { status: true } });
    return finishedAnswer(now?.status ?? "cleared");
  }
  const field = found.field;
  const after = readJson(found.afterJson);
  let patched = false;
  if (found.source === "google") {
    const profile = await managedProfile(accountId, found.profileId);
    try {
      if (!profile) throw new LocationFieldsError("nao_encontrado");
      await deps.google(accountId, profile.googleLocation, (client) => client.write(field, after, null));
      patched = true;
    } catch (e) {
      const problem = problemOf(e);
      await db.profileChange.update({ where: { id: found.id }, data: { status: "failed", errorCode: problem.code, errorText: problem.detail } });
      return { ok: false, ...problem };
    }
  }
  const now = deps.now();
  await db.$transaction(async (tx) => {
    const protection = await tx.profileProtection.findUnique({ where: { id: found.protectionId } });
    if (!protection) return;
    const approved = readApproved(protection.approvedJson);
    approved[field] = after;
    await tx.profileProtection.update({ where: { id: protection.id }, data: { approvedJson: JSON.stringify(approved), approvedAt: now } });
    await tx.profileChange.update({ where: { id: found.id }, data: { status: "kept", resolvedAt: now, resolvedBy: by, errorCode: null, errorText: null } });
  });
  return { ok: true, status: "kept", patched };
}

function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export type CheckSummary = { checked: boolean; changes: number; restored: number; failed: number; paused: boolean; charged: number; error: string | null };

type ProtectionRow = NonNullable<Awaited<ReturnType<typeof db.profileProtection.findUnique>>>;

type Renewal = Spent & { reference: string };

async function renewIn(tx: Tx, stale: ProtectionRow, now: Date): Promise<Renewal | null> {
  await tx.creditBalance.upsert({ where: { accountId: stale.accountId }, update: LOCK_BALANCE_ROW, create: { accountId: stale.accountId, balance: 0 } });
  const row = await tx.profileProtection.findUnique({ where: { id: stale.id } });
  const period = row?.status === "on" ? nextPeriod(row.profileId, row.paidThrough, now, true) : null;
  if (!row || !period) return null;
  const item = priceItemFor(row.autoRestore);
  const credits = quote(item);
  const spent = await spendIn(tx, row.accountId, item, credits, period.reference);
  if (spent.ok) await tx.profileProtection.update({ where: { id: row.id }, data: { periodStart: period.start, paidThrough: period.end, periodItem: item, periodCredits: credits } });
  else await tx.profileProtection.updateMany({ where: { id: row.id, status: "on" }, data: { status: "paused", pauseReason: "balance", claimedUntil: null } });
  return { ...spent, reference: period.reference };
}

async function renew(row: ProtectionRow, profileName: string, deps: ProtectionDeps): Promise<{ ok: true; charged: number } | { ok: false }> {
  const now = deps.now();
  if (!nextPeriod(row.profileId, row.paidThrough, now, true)) return { ok: true, charged: 0 };
  const outcome = await db.$transaction((tx) => renewIn(tx, row, now));
  if (!outcome) return { ok: true, charged: 0 };
  if (outcome.ok) return { ok: true, charged: outcome.charged };
  await deps.notify(row.accountId, {
    kind: "paused",
    profileId: row.profileId,
    key: `protection-paused:${row.id}:${outcome.reference}`,
    values: { name: profileName, needed: outcome.needed, balance: outcome.balance },
    detail: { protectionId: row.id, needed: outcome.needed, balance: outcome.balance },
  });
  return { ok: false };
}

async function recordDifferences(row: ProtectionRow, live: LiveProfile, now: Date): Promise<{ fresh: string[]; freshFields: ProtectedField[] }> {
  const approved = readApproved(row.approvedJson);
  const found = differences(approved, live);
  const open = await db.profileChange.findMany({ where: { protectionId: row.id, status: { in: [...OPEN_CHANGE, "restoring", "keeping"] } } });
  const byField = new Map(open.map((c) => [c.field, c]));
  const fresh: string[] = [];
  const freshFields: ProtectedField[] = [];
  for (const d of found) {
    const afterJson = JSON.stringify(d.after ?? null);
    const existing = byField.get(d.field);
    if (existing) {
      if (existing.status !== "open" && existing.status !== "failed") continue;
      const sameAfter = fieldKey(d.field, readJson(existing.afterJson)) === fieldKey(d.field, d.after);
      if (sameAfter && existing.source === d.source) continue;
      await db.profileChange.update({ where: { id: existing.id }, data: { afterJson, source: d.source, status: "open", detectedAt: now, errorCode: null, errorText: null, attempts: 0 } });
      fresh.push(`${d.field}:${afterJson}`);
      freshFields.push(d.field);
      continue;
    }
    await db.profileChange.create({
      data: { accountId: row.accountId, protectionId: row.id, profileId: row.profileId, field: d.field, source: d.source, beforeJson: JSON.stringify(approved[d.field] ?? null), afterJson, status: "open", detectedAt: now },
    });
    fresh.push(`${d.field}:${afterJson}`);
    freshFields.push(d.field);
  }
  const still = new Set(found.map((d) => d.field));
  const gone = open.filter((c) => (c.status === "open" || c.status === "failed") && !still.has(c.field as ProtectedField)).map((c) => c.id);
  if (gone.length) await db.profileChange.updateMany({ where: { id: { in: gone }, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
  return { fresh, freshFields };
}

async function autoRestore(row: ProtectionRow, profileName: string, deps: ProtectionDeps): Promise<{ restored: number; failed: number }> {
  const result = { restored: 0, failed: 0 };
  const now = deps.now();
  const day = utcDay(now);
  let count = row.autoDay === day ? row.autoCount : 0;
  const candidates = await db.profileChange.findMany({ where: { protectionId: row.id, OR: [{ status: "open" }, { status: "failed", attempts: { lt: MAX_AUTO_ATTEMPTS } }] }, orderBy: { detectedAt: "asc" } });
  for (const change of candidates) {
    if (restoresLeft(day, count, now) <= 0) {
      await deps.notify(row.accountId, { kind: "cap", profileId: row.profileId, key: `protection-cap:${row.id}:${day}`, values: { name: profileName }, detail: { protectionId: row.id, day } });
      break;
    }
    const outcome = await restoreChange(row.accountId, change.id, "auto", deps);
    if (outcome.ok && outcome.status !== "restored") continue;
    if (!outcome.ok && (outcome.code === "busy" || outcome.code === "not_found" || outcome.code === "off")) continue;
    count += 1;
    await db.profileProtection.update({ where: { id: row.id }, data: { autoDay: day, autoCount: count } });
    if (outcome.ok) {
      result.restored += 1;
      await deps.notify(row.accountId, { kind: "restored", profileId: row.profileId, key: `protection-restored:${change.id}`, fields: [change.field], values: { name: profileName }, detail: { protectionId: row.id, changeId: change.id, field: change.field } });
    } else {
      result.failed += 1;
      const detail = "detail" in outcome ? outcome.detail : null;
      await deps.notify(row.accountId, {
        kind: "restoreFailed",
        profileId: row.profileId,
        key: `protection-restore-failed:${change.id}:${change.attempts + 1}`,
        fields: [change.field],
        values: { name: profileName },
        reason: { code: outcome.code, detail },
        detail: { protectionId: row.id, changeId: change.id, field: change.field, code: outcome.code, ...(detail ? { text: detail } : {}) },
      });
    }
  }
  return result;
}

export async function checkProtection(protectionId: string, deps: ProtectionDeps = liveDeps()): Promise<CheckSummary> {
  const summary: CheckSummary = { checked: false, changes: 0, restored: 0, failed: 0, paused: false, charged: 0, error: null };
  const now = deps.now();
  const claimed = await db.profileProtection.updateMany({
    where: { id: protectionId, status: "on", OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] },
    data: { claimedUntil: new Date(now.getTime() + CLAIM_MS) },
  });
  if (claimed.count !== 1) return summary;
  let row = await db.profileProtection.findUnique({ where: { id: protectionId } });
  if (!row) return summary;
  const profile = await managedProfile(row.accountId, row.profileId);
  const name = profile?.name ?? "";
  const release = (data: { checkError: string | null }) => db.profileProtection.update({ where: { id: protectionId }, data: { ...data, checkedAt: deps.now(), claimedUntil: null } });
  if (!profile || !(await googleReady(row.accountId))) {
    await release({ checkError: "no_google" });
    return { ...summary, error: "no_google" };
  }
  const renewal = await renew(row, name, deps);
  if (!renewal.ok) return { ...summary, paused: true };
  summary.charged = renewal.charged;
  row = await db.profileProtection.findUnique({ where: { id: protectionId } });
  if (row?.status !== "on") return summary;
  let live: LiveProfile;
  try {
    live = await deps.google(row.accountId, profile.googleLocation, (c) => c.read());
  } catch (e) {
    const problem = problemOf(e);
    await release({ checkError: problem.code });
    return { ...summary, error: problem.code };
  }
  summary.checked = true;
  const { fresh, freshFields } = await recordDifferences(row, live, now);
  summary.changes = fresh.length;
  if (fresh.length) {
    await deps.notify(row.accountId, {
      kind: "changed",
      profileId: row.profileId,
      key: `protection-change:${row.id}:${shortHash(fresh.sort().join("\n"))}`,
      fields: freshFields,
      values: { name },
      detail: { protectionId: row.id, fields: freshFields, sources: Object.fromEntries(differences(readApproved(row.approvedJson), live).map((d) => [d.field, d.source])) },
    });
  }
  if (row.autoRestore) {
    const auto = await autoRestore(row, name, deps);
    summary.restored = auto.restored;
    summary.failed = auto.failed;
  }
  await release({ checkError: null });
  return summary;
}

export type RunSummary = { due: number; checked: number; changes: number; restored: number; failed: number; paused: number; charged: number; errors: number };

export async function runProtectionChecks(deps: ProtectionDeps = liveDeps(), options: { limit?: number; budgetMs?: number } = {}): Promise<RunSummary> {
  const started = Date.now();
  const now = deps.now();
  const due = await db.profileProtection.findMany({
    where: { status: "on", OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - CHECK_EVERY_MS) } }, { paidThrough: { lte: now } }] },
    orderBy: { checkedAt: "asc" },
    take: options.limit ?? 200,
    select: { id: true, accountId: true },
  });
  const out: RunSummary = { due: due.length, checked: 0, changes: 0, restored: 0, failed: 0, paused: 0, charged: 0, errors: 0 };
  for (const { id, accountId } of due) {
    if (Date.now() - started > (options.budgetMs ?? 240_000)) break;
    try {
      const r = await checkProtection(id, deps);
      if (r.checked) out.checked += 1;
      if (r.paused) out.paused += 1;
      if (r.error) out.errors += 1;
      out.changes += r.changes;
      out.restored += r.restored;
      out.failed += r.failed;
      out.charged += r.charged;
    } catch (e) {
      out.errors += 1;
      await reportJobError("profile-protection", e, { accountId });
      await db.profileProtection.updateMany({ where: { id }, data: { claimedUntil: null } }).catch(() => {});
    }
  }
  return out;
}

export type CheckNowResult = { ok: true; summary: CheckSummary } | { ok: false; code: "no_profile" | "wait" | "off" };

export async function checkProtectionNow(accountId: string, profileId: string, deps: ProtectionDeps = liveDeps()): Promise<CheckNowResult> {
  const row = await db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
  if (!row) return { ok: false, code: "no_profile" };
  if (row.status !== "on") return { ok: false, code: "off" };
  if (row.checkedAt && deps.now().getTime() - row.checkedAt.getTime() < CHECK_NOW_WAIT_MS) return { ok: false, code: "wait" };
  return { ok: true, summary: await checkProtection(row.id, deps) };
}
