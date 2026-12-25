import "server-only";

import { db } from "@/platform/db/db";
import type { AccountFailure, BusinessList } from "@/platform/google-business/locations-api";

const NETWORK = "GOOGLE_BUSINESS" as const;
const AUTO_REFRESH_MS = 24 * 60 * 60_000;

type Client = Pick<typeof db, "googleBusinessAccount" | "googleInvitation" | "connectedAccount">;

export type GoogleAccountStatus = {
  id: string;
  name: string;
  type: string;
  count: number;
  shared: number;
  listed: number;
  inUse: number;
  readAt: Date | null;
  error: AccountFailure | null;
};

export type GoogleInvitationView = { name: string; targetType: string; targetName: string; address: string | null };

export type GoogleAccountsView = {
  email: string | null;
  listedAt: Date | null;
  triedAt: Date | null;
  listError: AccountFailure | null;
  stale: boolean;
  totals: { listed: number; inUse: number };
  accounts: GoogleAccountStatus[];
  invitations: GoogleInvitationView[];
};

const sum = (counts: Map<string, number>): number => [...counts.values()].reduce((a, b) => a + b, 0);

const failure = (code: string | null, status: number | null): AccountFailure | null => (code ? { code, status } : null);

export function autoRefreshDue(times: { locationsListedAt: Date | null; listTriedAt: Date | null } | null, now: number): boolean {
  if (!times) return false;
  const last = Math.max(times.locationsListedAt?.getTime() ?? 0, times.listTriedAt?.getTime() ?? 0);
  return now - last > AUTO_REFRESH_MS;
}

export async function storeAccountStatus(tx: Client, accountId: string, list: BusinessList, now: Date): Promise<void> {
  const ids = list.accounts.map((c) => c.id);
  for (const c of list.accounts) {
    const base = { name: c.name.slice(0, 200), type: c.type, errorCode: c.error?.code.slice(0, 40) ?? null, errorStatus: c.error?.status ?? null };
    const read = c.error ? {} : { businessCount: c.count, sharedCount: c.shared, readAt: now };
    await tx.googleBusinessAccount.upsert({
      where: { accountId_googleAccount: { accountId, googleAccount: c.id } },
      create: { accountId, googleAccount: c.id, ...base, ...read },
      update: { ...base, ...read },
    });
  }
  await tx.googleBusinessAccount.deleteMany({ where: { accountId, googleAccount: { notIn: ids } } });
  await tx.googleInvitation.deleteMany({ where: { accountId, OR: [{ googleAccount: { in: list.invitationsReadFor } }, { googleAccount: { notIn: ids } }] } });
  for (const i of list.invitations) {
    const data = { googleAccount: i.googleAccount, targetType: i.targetType, targetName: i.targetName, address: i.address?.slice(0, 300) ?? null, role: i.role?.slice(0, 40) ?? null, readAt: now };
    await tx.googleInvitation.upsert({ where: { accountId_name: { accountId, name: i.name } }, create: { accountId, name: i.name, ...data }, update: data });
  }
  await tx.connectedAccount.updateMany({ where: { accountId, network: NETWORK }, data: { listTriedAt: now, listErrorCode: null, listErrorStatus: null } });
}

export async function recordListFailure(accountId: string, error: AccountFailure, now: Date): Promise<void> {
  await db.connectedAccount.updateMany({
    where: { accountId, network: NETWORK },
    data: { listTriedAt: now, listErrorCode: error.code.slice(0, 40), listErrorStatus: error.status },
  });
}

export async function saveLoginEmail(accountId: string, email: string): Promise<void> {
  await db.connectedAccount.updateMany({ where: { accountId, network: NETWORK }, data: { googleEmail: email.slice(0, 320) } });
}

export async function clearAccountStatus(tx: Client, accountId: string): Promise<void> {
  await tx.googleBusinessAccount.deleteMany({ where: { accountId } });
  await tx.googleInvitation.deleteMany({ where: { accountId } });
}

export async function readAccountStatus(accountId: string, now = Date.now()): Promise<GoogleAccountsView> {
  const [con, accounts, invitations, rows] = await Promise.all([
    db.connectedAccount.findUnique({
      where: { accountId_network: { accountId, network: NETWORK } },
      select: { googleEmail: true, locationsListedAt: true, listTriedAt: true, listErrorCode: true, listErrorStatus: true },
    }),
    db.googleBusinessAccount.findMany({ where: { accountId }, orderBy: { name: "asc" } }),
    db.googleInvitation.findMany({ where: { accountId }, orderBy: { targetName: "asc" } }),
    db.googleLocation.groupBy({ by: ["googleAccount", "selected"], where: { accountId }, _count: { _all: true } }),
  ]);
  const usedBy = new Map<string, number>();
  const listedBy = new Map<string, number>();
  for (const row of rows) {
    listedBy.set(row.googleAccount, (listedBy.get(row.googleAccount) ?? 0) + row._count._all);
    if (row.selected) usedBy.set(row.googleAccount, row._count._all);
  }
  return {
    email: con?.googleEmail ?? null,
    listedAt: con?.locationsListedAt ?? null,
    triedAt: con?.listTriedAt ?? null,
    listError: failure(con?.listErrorCode ?? null, con?.listErrorStatus ?? null),
    stale: autoRefreshDue(con ? { locationsListedAt: con.locationsListedAt, listTriedAt: con.listTriedAt } : null, now),
    totals: { listed: sum(listedBy), inUse: sum(usedBy) },
    accounts: accounts.map((a) => ({
      id: a.googleAccount,
      name: a.name,
      type: a.type,
      count: a.businessCount,
      shared: a.sharedCount,
      listed: listedBy.get(a.googleAccount) ?? 0,
      inUse: usedBy.get(a.googleAccount) ?? 0,
      readAt: a.readAt,
      error: failure(a.errorCode, a.errorStatus),
    })),
    invitations: invitations.map((i) => ({ name: i.name, targetType: i.targetType, targetName: i.targetName, address: i.address })),
  };
}
