import "server-only";

import { decryptSecret, encryptSecret } from "@/platform/ai/vault";
import { clearCache } from "@/features/connections/cache";
import { googleAccessToken, isRefreshToken, type OAuthClient } from "@/features/connections/google";
import { NETWORK_LABELS, isConnectableNetwork, type ConnectableNetwork } from "@/features/connections/catalog";
import * as googleBusiness from "@/platform/google-business";
import { storeList, clearLocations, locationsSummary } from "@/platform/google-business/locations-store";
import { connectionErrorText, networkText } from "@/features/connections/messages";
import type { NetworkTokens } from "@/features/connections/oauth";
import { ConnectionError, isTokenFailure, type Connection, type ConnectionCheck } from "@/features/connections/types";
import { prisma } from "@/platform/db/prisma";
import { failedAccountsText } from "@/platform/google-business/account-failures";
import { serverTranslation } from "@/platform/i18n/server";

export type ConnectionSummary = {
  network: ConnectableNetwork;
  accountName: string;
  externalAccountId: string;
  expiresAt: string | null;
  verifiedAt: string | null;
  viaOAuth: boolean;
  renewsItself: boolean;
  businesses?: { total: number; usedItems: number };
  googleEmail: string | null;
  googleAccounts: { total: number; failed: number };
};

export type ConnectionResult = { ok: boolean; message: string };

export type ConnectionFields = {
  token: unknown;
  clientId?: unknown;
  clientSecret?: unknown;
};

export type ConnectionTestResult = ConnectionResult & { account?: string; expiresAt?: string | null };

const MIN_TOKEN_LENGTH = 20;

function cleanText(value: unknown, maxLength = 4000): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function pastedToken(fields: ConnectionFields): string {
  return cleanText(fields.token).replace(/^Bearer\s+/i, "");
}

function looksLikeToken(token: string): boolean {
  return token.length >= MIN_TOKEN_LENGTH && !/\s/.test(token);
}

function clientFromFields(fields: ConnectionFields): OAuthClient | null {
  const id = cleanText(fields.clientId, 300);
  const secret = cleanText(fields.clientSecret, 300);
  return id && secret ? { id, secret } : null;
}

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

async function usableAccessToken(network: ConnectableNetwork, token: string, client: OAuthClient | null): Promise<string> {
  if (!isRefreshToken(token)) return token;
  return (await googleAccessToken(network, token, client)).accessToken;
}

function cachePrefix(accountId: string, network: ConnectableNetwork): string {
  return `${accountId}:${network}:`;
}

export async function listConnections(accountId: string): Promise<ConnectionSummary[]> {
  await prisma.connectedAccount.deleteMany({ where: { accountId, network: { not: "GOOGLE_BUSINESS" } } });
  const rows = await prisma.connectedAccount.findMany({
    where: { accountId, network: "GOOGLE_BUSINESS" },
    select: { displayName: true, externalAccountId: true, expiresAt: true, validatedAt: true, encryptedRefreshToken: true, encryptedApp: true, googleEmail: true },
  });
  const businesses = rows.length ? await locationsSummary(accountId) : null;
  const [total, failed] = rows.length
    ? await Promise.all([prisma.googleBusinessAccount.count({ where: { accountId } }), prisma.googleBusinessAccount.count({ where: { accountId, errorCode: { not: null } } })])
    : [0, 0];
  return rows.map((row) => ({
    ...(businesses ? { businesses } : {}),
    network: "GOOGLE_BUSINESS",
    accountName: row.displayName,
    externalAccountId: row.externalAccountId,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    verifiedAt: row.validatedAt?.toISOString() ?? null,
    viaOAuth: !!row.encryptedRefreshToken,
    renewsItself: !!row.encryptedApp,
    googleEmail: row.googleEmail,
    googleAccounts: { total, failed },
  }));
}

async function checkToken(network: ConnectableNetwork, token: string, fields: ConnectionFields): Promise<ConnectionCheck> {
  try {
    return googleBusiness.test(await usableAccessToken(network, token, clientFromFields(fields)));
  } catch (error) {
    const fallback = error instanceof Error ? error.message : await networkText("trocarRefreshFalhou");
    return { ok: false, account: null, reason: await connectionErrorText(error, fallback) };
  }
}

async function invalidTokenMessage(network: ConnectableNetwork): Promise<string> {
  return `${NETWORK_LABELS[network]}: ${await networkText("coleToken")}`;
}

export async function testConnection(rawNetwork: unknown, fields: ConnectionFields): Promise<ConnectionTestResult> {
  if (!isConnectableNetwork(rawNetwork)) return { ok: false, message: await networkText("escolhaRede") };
  const token = pastedToken(fields);
  if (!looksLikeToken(token)) return { ok: false, message: await invalidTokenMessage(rawNetwork) };
  const check = await checkToken(rawNetwork, token, fields);
  if (!check.ok) return { ok: false, message: check.reason };
  return {
    ok: true,
    message: await networkText("funcionou", { account: check.account.name }),
    account: check.account.name,
    expiresAt: check.account.expiresAt?.toISOString() ?? null,
  };
}

type StoredConnection = {
  encryptedApp: string | null;
  encryptedToken: string;
  encryptedRefreshToken: string | null;
  expiresAt: Date | null;
};

async function saveConnection(
  accountId: string,
  network: ConnectableNetwork,
  check: Extract<ConnectionCheck, { ok: true }>,
  stored: StoredConnection,
): Promise<void> {
  const data = {
    ...stored,
    externalAccountId: check.account.id,
    displayName: check.account.name.slice(0, 200),
    validatedAt: new Date(),
    googleEmail: check.email?.slice(0, 320) ?? null,
  };
  await prisma.connectedAccount.upsert({
    where: { accountId_network: { accountId, network } },
    create: { accountId, network, ...data },
    update: data,
  });
  if (check.businesses) await storeList(accountId, check.businesses);
  clearCache(cachePrefix(accountId, network));
}

async function missingAccountsNotice(check: Extract<ConnectionCheck, { ok: true }>): Promise<string> {
  const accounts = check.businesses?.contas ?? [];
  if (!accounts.some((account) => account.erro)) return "";
  return ` ${await networkText("contasSemResposta", { names: failedAccountsText(accounts, await serverTranslation("app.empresas")) })}`;
}

export async function connectNetwork(accountId: string, rawNetwork: unknown, fields: ConnectionFields): Promise<ConnectionResult> {
  if (!isConnectableNetwork(rawNetwork)) return { ok: false, message: await networkText("escolhaRede") };
  const network = rawNetwork;
  const token = pastedToken(fields);
  if (!looksLikeToken(token)) return { ok: false, message: await invalidTokenMessage(network) };

  const check = await checkToken(network, token, fields);
  if (!check.ok) return { ok: false, message: check.reason };

  const client = clientFromFields(fields);
  const renewsWithRefreshToken = isRefreshToken(token);
  await saveConnection(accountId, network, check, {
    encryptedApp: client ? encryptSecret(JSON.stringify(client)) : null,
    encryptedToken: encryptSecret(token),
    encryptedRefreshToken: null,
    expiresAt: renewsWithRefreshToken ? null : check.account.expiresAt,
  });
  const messageKey = client || renewsWithRefreshToken ? "conectouRenova" : "conectou";
  return { ok: true, message: `${await networkText(messageKey, { network: NETWORK_LABELS[network], account: check.account.name })}${await missingAccountsNotice(check)}` };
}

export async function connectNetworkWithOAuth(accountId: string, network: ConnectableNetwork, tokens: NetworkTokens): Promise<ConnectionResult> {
  const check = await googleBusiness.test(tokens.token);
  if (!check.ok) return { ok: false, message: check.reason };
  await saveConnection(accountId, network, check, {
    encryptedApp: null,
    encryptedToken: encryptSecret(tokens.token),
    encryptedRefreshToken: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
    expiresAt: tokens.expiresAt,
  });
  return { ok: true, message: `${await networkText("conectadoOAuth", { network: NETWORK_LABELS[network], account: check.account.name })}${await missingAccountsNotice(check)}` };
}

export async function disconnectNetwork(accountId: string, rawNetwork: unknown): Promise<ConnectionResult> {
  if (!isConnectableNetwork(rawNetwork)) return { ok: false, message: await networkText("redeDesconhecida") };
  await prisma.connectedAccount.deleteMany({ where: { accountId, network: rawNetwork } });
  await clearLocations(accountId);
  clearCache(cachePrefix(accountId, rawNetwork));
  return { ok: true, message: await networkText("desconectado", { network: NETWORK_LABELS[rawNetwork] }) };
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
