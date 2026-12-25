import "server-only";

import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import { quote } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";
import { LocationFieldsError, type LiveProfile } from "@/platform/google-business/location-fields-api";

import { liveDeps, problemOf, type GoogleProblemCode, type ProtectionDeps } from "./deps";
import { googleReady, managedProfile } from "./managed-profiles";
import { approvedFrom, differences, isField, LOCK_PROTECTION_ROW, nextPeriod, OPEN_CHANGE, priceItemFor, readApproved, readJson, upgradeCost, type ChangeStatus } from "./model";
import { spendIn } from "./spend";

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
    const [protection] = await tx.profileProtection.updateManyAndReturn({ where: { id: found.protectionId }, data: LOCK_PROTECTION_ROW });
    if (!protection) return;
    const approved = readApproved(protection.approvedJson);
    approved[field] = after;
    await tx.profileProtection.update({ where: { id: protection.id }, data: { approvedJson: JSON.stringify(approved), approvedAt: now } });
    await tx.profileChange.update({ where: { id: found.id }, data: { status: "kept", resolvedAt: now, resolvedBy: by, errorCode: null, errorText: null } });
  });
  return { ok: true, status: "kept", patched };
}
