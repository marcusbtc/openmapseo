import "server-only";

import { db } from "@/platform/db/db";
import { withConnection } from "@/platform/google-connection/connection";
import { googleAccessToken } from "@/platform/google-connection/google";
import { isTokenFailure } from "@/platform/google-connection/types";
import { listBusinesses } from "@/platform/google-business";
import { autoRefreshDue, recordListFailure, saveLoginEmail } from "@/platform/google-business/account-status-store";
import { failureOf, type BusinessList } from "@/platform/google-business/locations-api";
import { storeList } from "./locations-store";
import { connectionErrorText, networkText } from "@/platform/google-connection/messages";

const NETWORK = "GOOGLE_BUSINESS" as const;
const LIST_WAIT_MS = 90_000;

export type UpdateFailure = "not_connected" | "wait" | "expired" | "failed" | "fresh";

export type UpdateResult = { ok: true; total: number; accounts: number; withError: number } | { ok: false; message: string; reason: UpdateFailure };

export type ListReader = (accountId: string) => Promise<{ list: BusinessList; email: string | null }>;

const readFromGoogle: ListReader = (accountId) =>
  withConnection(accountId, NETWORK, async (c) => {
    const list = await listBusinesses(c.token);
    const email = await googleAccessToken(NETWORK, c.token).then((access) => access.email, () => null);
    return { list, email };
  });

const LIST_TIMES = { locationsListedAt: true, listTriedAt: true } as const;

export async function refreshList(accountId: string, now = Date.now(), read: ListReader = readFromGoogle): Promise<UpdateResult> {
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: LIST_TIMES });
  if (!con) return { ok: false, reason: "not_connected", message: await networkText("gbpNaoConectado") };
  const latest = con.locationsListedAt?.getTime() ?? 0;
  if (now - latest < LIST_WAIT_MS) return { ok: false, reason: "wait", message: "wait" };
  const idle = { OR: [{ listTriedAt: null }, { listTriedAt: { lt: new Date(now - LIST_WAIT_MS) } }] };
  const claimed = await db.connectedAccount.updateMany({ where: { accountId, network: NETWORK, ...idle }, data: { listTriedAt: new Date(now) } });
  if (claimed.count === 0) return { ok: false, reason: "wait", message: "wait" };
  try {
    const { list, email } = await read(accountId);
    await storeList(accountId, list, new Date(now));
    if (email) await saveLoginEmail(accountId, email);
    const withError = list.accounts.filter((c) => c.error).length;
    console.info(`[google-empresa] lista lida: contas=${list.accounts.length} locais=${list.total} chamadas=${list.calls} contasComErro=${withError} convites=${list.invitations.length}`);
    return { ok: true, total: list.total, accounts: list.accounts.length, withError };
  } catch (e) {
    await recordListFailure(accountId, failureOf(e), new Date(now));
    return { ok: false, reason: isTokenFailure(e) ? "expired" : "failed", message: await connectionErrorText(e, await networkText("listaFalhou")) };
  }
}

export async function refreshIfStale(accountId: string, now = Date.now(), read: ListReader = readFromGoogle): Promise<UpdateResult> {
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { ...LIST_TIMES, validatedAt: true } });
  if (!con?.validatedAt || !autoRefreshDue(con, now)) return { ok: false, reason: "fresh", message: "fresh" };
  return refreshList(accountId, now, read);
}
