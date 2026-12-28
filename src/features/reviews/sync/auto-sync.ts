import "server-only";

import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";

import { autoSyncDue, autoSyncFreshMs, lastSyncedAt, nextAutoSyncAt, storedFrequency, type AutoSyncFrequency } from "./auto-sync-model";
import { inboxProfiles, syncMarks } from "../inbox/inbox-store";
import { realSyncDeps, syncInbox, type SyncDeps, type SyncSummary } from "../inbox/inbox-sync";

const NETWORK = "GOOGLE_BUSINESS" as const;
const CLAIM_MS = 5 * 60_000;
const DEFAULT_LIMIT = 100;
const DEFAULT_BUDGET_MS = 200_000;

export type AutoSyncSetting = { frequency: AutoSyncFrequency; lastSyncedAt: Date | null; nextRunAt: Date | null };

export async function readAutoSync(accountId: string, options: { allowed?: readonly string[] | null; now?: Date } = {}): Promise<AutoSyncSetting> {
  const [row, profiles, marks] = await Promise.all([
    db.reviewAutoSync.findUnique({ where: { accountId }, select: { frequency: true, lastRunAt: true } }),
    inboxProfiles(accountId, options.allowed ?? null),
    syncMarks(accountId),
  ]);
  const frequency = storedFrequency(row?.frequency);
  return {
    frequency,
    lastSyncedAt: lastSyncedAt(marks, profiles.map((profile) => profile.location)),
    nextRunAt: nextAutoSyncAt(frequency, row?.lastRunAt ?? null, options.now ?? new Date()),
  };
}

export async function saveAutoSync(accountId: string, frequency: AutoSyncFrequency): Promise<void> {
  await db.reviewAutoSync.upsert({ where: { accountId }, create: { accountId, frequency }, update: { frequency } });
}

async function connectedAccounts(): Promise<string[]> {
  const rows = await db.connectedAccount.findMany({ where: { network: NETWORK, validatedAt: { not: null } }, select: { accountId: true } });
  const ids = rows.map((row) => row.accountId);
  if (!ids.length) return [];
  const linked = await db.googleProfile.findMany({ where: { accountId: { in: ids }, active: true, googleLocation: { not: null } }, distinct: ["accountId"], select: { accountId: true } });
  return linked.map((row) => row.accountId);
}

type DueAccount = { accountId: string; frequency: AutoSyncFrequency; lastRunAt: Date | null };

async function dueAccounts(now: Date, limit: number): Promise<DueAccount[]> {
  const ids = await connectedAccounts();
  if (!ids.length) return [];
  const rows = await db.reviewAutoSync.findMany({ where: { accountId: { in: ids } }, select: { accountId: true, frequency: true, lastRunAt: true, claimedUntil: true } });
  const byAccount = new Map(rows.map((row) => [row.accountId, row]));
  const due: DueAccount[] = [];
  for (const accountId of ids) {
    const row = byAccount.get(accountId);
    if (row?.claimedUntil && row.claimedUntil.getTime() > now.getTime()) continue;
    const frequency = storedFrequency(row?.frequency);
    const lastRunAt = row?.lastRunAt ?? null;
    if (autoSyncDue(frequency, lastRunAt, now)) due.push({ accountId, frequency, lastRunAt });
  }
  return due.sort((a, b) => (a.lastRunAt?.getTime() ?? 0) - (b.lastRunAt?.getTime() ?? 0)).slice(0, limit);
}

async function claim(accountId: string, now: Date): Promise<Date | null> {
  const claimedUntil = new Date(now.getTime() + CLAIM_MS);
  await db.reviewAutoSync.upsert({ where: { accountId }, create: { accountId }, update: { accountId } });
  const claimed = await db.reviewAutoSync.updateMany({
    where: { accountId, OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] },
    data: { claimedUntil },
  });
  return claimed.count === 1 ? claimedUntil : null;
}

function leftForNextRun(done: SyncSummary, now: Date): boolean {
  if (!done.ok) return false;
  return done.locations.some((item) => item.status === "waiting" && item.until !== null && Date.parse(item.until) <= now.getTime());
}

export type AutoSyncRun = { due: number; accounts: number; locations: number; reviews: number; errors: number };

export async function runReviewAutoSync(deps: SyncDeps = realSyncDeps(), options: { limit?: number; budgetMs?: number } = {}): Promise<AutoSyncRun> {
  const started = Date.now();
  const due = await dueAccounts(deps.now(), options.limit ?? DEFAULT_LIMIT);
  const out: AutoSyncRun = { due: due.length, accounts: 0, locations: 0, reviews: 0, errors: 0 };
  for (const account of due) {
    if (out.accounts > 0 && Date.now() - started >= (options.budgetMs ?? DEFAULT_BUDGET_MS)) break;
    const now = deps.now();
    const claimedUntil = await claim(account.accountId, now);
    if (!claimedUntil) continue;
    out.accounts += 1;
    let lastError: string | null = null;
    let finished = true;
    try {
      const done = await syncInbox(account.accountId, { freshMs: autoSyncFreshMs(account.frequency), job: "review-auto-sync" }, deps);
      if (done.ok) {
        out.locations += done.synced;
        out.reviews += done.reviews;
        finished = !leftForNextRun(done, now);
      } else if (done.codigo !== "sem_perfil") {
        lastError = done.codigo;
        out.errors += 1;
      }
    } catch (error) {
      lastError = "error";
      out.errors += 1;
      await reportJobError("review-auto-sync", error, { accountId: account.accountId });
    }
    await db.reviewAutoSync.updateMany({ where: { accountId: account.accountId, claimedUntil }, data: { claimedUntil: null, lastError, ...(finished ? { lastRunAt: now } : {}) } });
  }
  return out;
}
