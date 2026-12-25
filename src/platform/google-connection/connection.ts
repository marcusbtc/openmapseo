import "server-only";

import { decryptSecret } from "@/platform/ai/vault";
import { prisma } from "@/platform/db/prisma";

import { googleAccessToken, isRefreshToken, type OAuthClient } from "./google";
import type { ConnectableNetwork } from "./network";
import { ConnectionError, isTokenFailure, type Connection } from "./types";

function readStoredClient(encrypted: string | null): OAuthClient | null {
  if (!encrypted) return null;
  try {
    const stored = JSON.parse(decryptSecret(encrypted)) as { id?: string; secret?: string; segredo?: string };
    const secret = stored.secret ?? stored.segredo;
    return stored.id && secret ? { id: stored.id, secret } : null;
  } catch {
    return null;
  }
}

export async function usableAccessToken(network: ConnectableNetwork, token: string, client: OAuthClient | null): Promise<string> {
  if (!isRefreshToken(token)) return token;
  return (await googleAccessToken(network, token, client)).accessToken;
}

function markBroken(id: string) {
  return prisma.connectedAccount.update({ where: { id }, data: { validatedAt: null } });
}

async function openConnection(accountId: string, network: ConnectableNetwork): Promise<{ id: string; connection: Connection }> {
  const row = await prisma.connectedAccount.findUnique({
    where: { accountId_network: { accountId, network } },
    select: { id: true, encryptedToken: true, encryptedRefreshToken: true, encryptedApp: true, externalAccountId: true, validatedAt: true, expiresAt: true },
  });
  if (!row) throw new ConnectionError(network, "badInput", "naoConectado");
  if (!row.validatedAt) throw new ConnectionError(network, "expiredToken", "tokenParou");
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    await markBroken(row.id);
    throw new ConnectionError(network, "expiredToken", "tokenVenceuRenove");
  }
  const token = await usableAccessToken(network, decryptSecret(row.encryptedToken), readStoredClient(row.encryptedApp));
  const refreshToken = row.encryptedRefreshToken ? decryptSecret(row.encryptedRefreshToken) : null;
  return { id: row.id, connection: { token, refreshToken, externalAccountId: row.externalAccountId } };
}

export async function withConnection<T>(
  accountId: string,
  network: ConnectableNetwork,
  run: (connection: Connection) => Promise<T>,
  breaksConnection: (error: unknown) => boolean = isTokenFailure,
): Promise<T> {
  let opened: { id: string; connection: Connection };
  try {
    opened = await openConnection(accountId, network);
  } catch (error) {
    if (isTokenFailure(error)) await prisma.connectedAccount.updateMany({ where: { accountId, network }, data: { validatedAt: null } });
    throw error;
  }
  try {
    return await run(opened.connection);
  } catch (error) {
    if (breaksConnection(error)) await markBroken(opened.id);
    throw error;
  }
}
