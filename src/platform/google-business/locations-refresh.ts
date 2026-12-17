import "server-only";

import { db } from "@/platform/db/db";
import { withConnection } from "@/features/connections/accounts";
import { listBusinesses } from "@/platform/google-business";
import { storeList } from "@/platform/google-business/locations-store";
import { connectionErrorText, networkText } from "@/features/connections/messages";

const NETWORK = "GOOGLE_BUSINESS" as const;
const LIST_WAIT_MS = 90_000;

export type UpdateResult = { ok: true; total: number; contas: number; withError: number } | { ok: false; mensagem: string };

export async function refreshList(accountId: string, now = Date.now()): Promise<UpdateResult> {
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { locationsListedAt: true } });
  if (!con) return { ok: false, mensagem: await networkText("gbpNaoConectado") };
  const latest = con.locationsListedAt?.getTime() ?? 0;
  if (now - latest < LIST_WAIT_MS) return { ok: false, mensagem: "wait" };
  try {
    const list = await withConnection(accountId, NETWORK, (c) => listBusinesses(c.token));
    await storeList(accountId, list);
    console.info(`[google-empresa] lista lida: contas=${list.contas.length} locais=${list.total} chamadas=${list.calls} contasComErro=${list.contas.filter((c) => c.erro).length}`);
    return { ok: true, total: list.total, contas: list.contas.length, withError: list.contas.filter((c) => c.erro).length };
  } catch (e) {
    return { ok: false, mensagem: await connectionErrorText(e, await networkText("listaFalhou")) };
  }
}
