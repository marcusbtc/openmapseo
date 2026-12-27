import "server-only";

import { shownScopes, storedScopes } from "@/platform/auth/agents/oauth-scopes";
import { AGENT_TOKEN_PREFIXES, hashAgentToken } from "@/platform/auth/agents/agent-rules";
import { db } from "@/platform/db/db";
import type { AccountScope } from "@/platform/auth/agents/account-scopes";

const LAST_USED_RESOLUTION_MS = 60_000;

export const UNUSED_CLIENT_MS = 24 * 60 * 60_000;

export type AgentAccess = {
  grantId: string;
  clientId: string;
  accountId: string;
  userId: string;
  clientName: string;
  scopes: AccountScope[];
  resources: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
};

export function storedList(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

const expired = (date: Date) => date.getTime() <= Date.now();

function recordUse(consentId: string, lastUsedAt: Date | null): void {
  if (lastUsedAt && Date.now() - lastUsedAt.getTime() <= LAST_USED_RESOLUTION_MS) return;
  void db.authOAuthConsent.update({ where: { id: consentId }, data: { lastUsedAt: new Date() } }).catch(() => {});
}

async function liveSession(sessionId: string | null): Promise<boolean> {
  if (!sessionId) return true;
  const session = await db.authSession.findUnique({ where: { id: sessionId }, select: { expiresAt: true } });
  return !!session && !expired(session.expiresAt);
}

export async function accessGrant(token: string): Promise<AgentAccess | null> {
  if (!token.startsWith(AGENT_TOKEN_PREFIXES.access)) return null;
  const row = await db.authOAuthAccessToken.findUnique({
    where: { token: hashAgentToken(token.slice(AGENT_TOKEN_PREFIXES.access.length)) },
    include: { client: { select: { clientId: true, name: true, disabled: true } }, user: { select: { id: true, accountId: true } } },
  });
  if (!row || row.revoked || expired(row.expiresAt) || !row.user || row.client.disabled) return null;
  if (!(await liveSession(row.sessionId))) return null;
  const consent = await db.authOAuthConsent.findFirst({ where: { clientId: row.clientId, userId: row.user.id }, orderBy: { createdAt: "asc" } });
  if (!consent) return null;
  recordUse(consent.id, consent.lastUsedAt);
  return {
    grantId: consent.id,
    clientId: row.clientId,
    accountId: row.user.accountId,
    userId: row.user.id,
    clientName: row.client.name ?? row.clientId,
    scopes: storedScopes(storedList(row.scopes)),
    resources: storedList(row.resources),
    createdAt: consent.createdAt,
    lastUsedAt: consent.lastUsedAt,
  };
}

export async function activeAgents(accountId: string) {
  const now = new Date();
  const consents = await db.authOAuthConsent.findMany({
    where: { user: { accountId }, client: { refreshTokens: { some: { revoked: null, expiresAt: { gt: now } } } } },
    orderBy: { createdAt: "desc" },
    include: { client: { select: { name: true, clientId: true, redirectUris: true, refreshTokens: { where: { revoked: null, expiresAt: { gt: now } }, select: { userId: true } } } }, user: { select: { id: true, name: true, email: true } } },
  });
  return consents
    .filter((consent) => consent.user && consent.client.refreshTokens.some((token) => token.userId === consent.userId))
    .map((consent) => ({
      id: consent.id,
      userId: consent.user!.id,
      scopes: shownScopes(storedList(consent.scopes)),
      createdAt: consent.createdAt,
      lastUsedAt: consent.lastUsedAt,
      client: { name: consent.client.name ?? consent.client.clientId, redirectUris: storedList(consent.client.redirectUris) },
      user: { name: consent.user!.name, email: consent.user!.email },
    }));
}

export async function grantOwner(accountId: string, grantId: string): Promise<string | null> {
  const consent = await db.authOAuthConsent.findFirst({ where: { id: grantId, user: { accountId } }, select: { userId: true } });
  return consent?.userId ?? null;
}

export async function revokeGrant(grantId: string): Promise<void> {
  const consent = await db.authOAuthConsent.findUnique({ where: { id: grantId }, select: { clientId: true, userId: true } });
  if (!consent?.userId) return;
  const where = { clientId: consent.clientId, userId: consent.userId };
  const now = new Date();
  await db.$transaction([
    db.authOAuthAccessToken.updateMany({ where: { ...where, revoked: null }, data: { revoked: now } }),
    db.authOAuthRefreshToken.updateMany({ where: { ...where, revoked: null }, data: { revoked: now } }),
    db.authOAuthConsent.deleteMany({ where }),
  ]);
}

export async function agentClient(clientId: string): Promise<{ name: string; redirectUris: string[] } | null> {
  if (clientId.length > 200) return null;
  const client = await db.authOAuthClient.findUnique({ where: { clientId }, select: { name: true, clientId: true, redirectUris: true, disabled: true } });
  if (!client || client.disabled) return null;
  return { name: client.name ?? client.clientId, redirectUris: storedList(client.redirectUris) };
}

export async function deleteUnusedClients(now = new Date()): Promise<number> {
  const { count } = await db.authOAuthClient.deleteMany({
    where: {
      createdAt: { lt: new Date(now.getTime() - UNUSED_CLIENT_MS) },
      consents: { none: {} },
      accessTokens: { none: {} },
      refreshTokens: { none: {} },
    },
  });
  return count;
}
