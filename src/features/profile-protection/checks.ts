import "server-only";

import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import { quote } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";
import { fieldKey, type ProtectedField } from "@/platform/google-business/location-fields";
import type { LiveProfile } from "@/platform/google-business/location-fields-api";
import { reportJobError } from "@/platform/observability/jobs";
import type { ProtectionNotice } from "@/features/alerts/service";
import { shortHash } from "@/platform/crypto/short-hash";

import { liveDeps, problemOf, type ProtectionDeps } from "./deps";
import { settleInterrupted } from "./interrupted";
import { googleReady, managedProfile } from "./managed-profiles";
import { CHECK_EVERY_MS, CLAIM_MS, differences, nextPeriod, OPEN_CHANGE, priceItemFor, readApproved, readJson, restoresLeft, utcDay, WORKING_CHANGE } from "./model";
import { restoreChange } from "./service";
import { spendIn, type Spent, type Tx } from "./spend";

const MAX_AUTO_ATTEMPTS = 3;
const CHECK_NOW_WAIT_MS = 60_000;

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
  else await tx.profileProtection.updateMany({ where: { id: row.id, status: "on" }, data: { status: "paused", pauseReason: "balance" } });
  return { ...spent, reference: period.reference };
}

async function renew(row: ProtectionRow, profileName: string, deps: ProtectionDeps): Promise<{ ok: true; charged: number } | { ok: false }> {
  const now = deps.now();
  if (!nextPeriod(row.profileId, row.paidThrough, now, true)) return { ok: true, charged: 0 };
  const outcome = await db.$transaction((tx) => renewIn(tx, row, now));
  if (!outcome) return { ok: true, charged: 0 };
  if (outcome.ok) return { ok: true, charged: outcome.charged };
  await deps.notify(row.accountId, [
    {
      kind: "paused",
      profileId: row.profileId,
      key: `protection-paused:${row.id}:${outcome.reference}`,
      values: { name: profileName, needed: outcome.needed, balance: outcome.balance },
      detail: { protectionId: row.id, needed: outcome.needed, balance: outcome.balance },
    },
  ]);
  return { ok: false };
}

async function recordDifferences(row: ProtectionRow, live: LiveProfile, now: Date): Promise<{ fresh: string[]; freshFields: ProtectedField[] }> {
  const approved = readApproved(row.approvedJson);
  const found = differences(approved, live);
  const open = await db.profileChange.findMany({ where: { protectionId: row.id, status: { in: [...OPEN_CHANGE, ...WORKING_CHANGE] } } });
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

async function autoRestore(row: ProtectionRow, profileName: string, notices: ProtectionNotice[], deps: ProtectionDeps): Promise<{ restored: number; failed: number }> {
  const result = { restored: 0, failed: 0 };
  const now = deps.now();
  const day = utcDay(now);
  let count = row.autoDay === day ? row.autoCount : 0;
  const candidates = await db.profileChange.findMany({ where: { protectionId: row.id, OR: [{ status: "open" }, { status: "failed", attempts: { lt: MAX_AUTO_ATTEMPTS } }] }, orderBy: { detectedAt: "asc" } });
  for (const change of candidates) {
    if (restoresLeft(day, count, now) <= 0) {
      notices.push({ kind: "cap", profileId: row.profileId, key: `protection-cap:${row.id}:${day}`, values: { name: profileName }, detail: { protectionId: row.id, day } });
      break;
    }
    const outcome = await restoreChange(row.accountId, change.id, "auto", deps);
    if (outcome.ok && outcome.status !== "restored") continue;
    if (!outcome.ok && (outcome.code === "busy" || outcome.code === "not_found" || outcome.code === "off")) continue;
    count += 1;
    await db.profileProtection.update({ where: { id: row.id }, data: { autoDay: day, autoCount: count } });
    if (outcome.ok) {
      result.restored += 1;
      notices.push({ kind: "restored", profileId: row.profileId, key: `protection-restored:${change.id}`, fields: [change.field], values: { name: profileName }, detail: { protectionId: row.id, changeId: change.id, field: change.field } });
    } else {
      result.failed += 1;
      const detail = "detail" in outcome ? outcome.detail : null;
      notices.push({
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
  const claimedUntil = new Date(now.getTime() + CLAIM_MS);
  const claimed = await db.profileProtection.updateMany({
    where: { id: protectionId, status: "on", OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] },
    data: { claimedUntil },
  });
  if (claimed.count !== 1) return summary;
  try {
    return await checkClaimed(protectionId, claimedUntil, now, summary, deps);
  } finally {
    await db.profileProtection.updateMany({ where: { id: protectionId, claimedUntil }, data: { claimedUntil: null } });
  }
}

async function checkClaimed(protectionId: string, claimedUntil: Date, now: Date, summary: CheckSummary, deps: ProtectionDeps): Promise<CheckSummary> {
  let row = await db.profileProtection.findUnique({ where: { id: protectionId } });
  if (!row) return summary;
  const profile = await managedProfile(row.accountId, row.profileId);
  const name = profile?.name ?? "";
  const record = (data: { checkError: string | null }) => db.profileProtection.updateMany({ where: { id: protectionId, claimedUntil }, data: { ...data, checkedAt: deps.now() } });
  if (!profile || !(await googleReady(row.accountId))) {
    await record({ checkError: "no_google" });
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
    await record({ checkError: problem.code });
    return { ...summary, error: problem.code };
  }
  summary.checked = true;
  await settleInterrupted(protectionId, live, now);
  row = await db.profileProtection.findUnique({ where: { id: protectionId } });
  if (row?.status !== "on") return summary;
  const { fresh, freshFields } = await recordDifferences(row, live, now);
  summary.changes = fresh.length;
  const notices: ProtectionNotice[] = [];
  if (fresh.length) {
    notices.push({
      kind: "changed",
      profileId: row.profileId,
      key: `protection-change:${row.id}:${shortHash(fresh.sort().join("\n"))}`,
      fields: freshFields,
      values: { name },
      detail: { protectionId: row.id, fields: freshFields, sources: Object.fromEntries(differences(readApproved(row.approvedJson), live).map((d) => [d.field, d.source])) },
    });
  }
  try {
    if (row.autoRestore) {
      const auto = await autoRestore(row, name, notices, deps);
      summary.restored = auto.restored;
      summary.failed = auto.failed;
    }
  } finally {
    if (notices.length) await deps.notify(row.accountId, notices);
  }
  await record({ checkError: null });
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
