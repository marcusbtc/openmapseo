import "server-only";

import type { AccountContext } from "@/features/account-api/action";
import { authenticateAccount } from "@/features/account-api/run";
import { accountLocked } from "@/platform/selling/account";
import type { AccountApiKey } from "@/generated/prisma/client";

import { AGENT_TOKEN_PREFIXES } from "@/platform/auth/agents/agent-rules";
import { oauthBase } from "./base";
import { bearerChallenge, type McpPath } from "@/platform/auth/agents/metadata";
import { MCP_PATH } from "@/platform/auth/agents/paths";
import { mayConnectAgents } from "./person";
import { resourceAccepted } from "@/platform/auth/agents/resource";
import { accessGrant, type AgentAccess } from "./store";

export type McpAuthentication = { ok: true; context: AccountContext } | { ok: false; message: string; challenge: string };

const SIGN_IN_NEEDED = "Sign in to use this server: the MCP client opens the Open Map SEO sign-in in the browser. An account key in Authorization: Bearer <key> works.";
const TOKEN_REFUSED = "The access token is not valid, expired, was revoked or was issued for another server. Sign in again.";

function agentKey(access: AgentAccess): AccountApiKey {
  return {
    id: access.grantId,
    accountId: access.accountId,
    name: access.clientName,
    prefix: "oauth",
    hash: "",
    scopes: access.scopes,
    createdById: access.userId,
    createdAt: access.createdAt,
    lastUsedAt: access.lastUsedAt,
    revokedAt: null,
  };
}

export async function agentContext(token: string, base: string, path: McpPath = MCP_PATH): Promise<AccountContext | null> {
  const access = await accessGrant(token);
  if (!access || !access.resources.every((resource) => resourceAccepted(base, resource, path))) return null;
  if (!(await mayConnectAgents(access.userId, access.accountId))) return null;
  return { accountId: access.accountId, key: agentKey(access), locked: await accountLocked(access.accountId) };
}

export async function authenticateMcp(request: Request, path: McpPath = MCP_PATH): Promise<McpAuthentication> {
  const base = await oauthBase(request);
  const header = request.headers.get("authorization");
  const token = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "")?.[1] ?? null;
  if (token?.startsWith(AGENT_TOKEN_PREFIXES.access)) {
    const context = await agentContext(token, base, path);
    return context ? { ok: true, context } : { ok: false, message: TOKEN_REFUSED, challenge: bearerChallenge(base, path, "invalid_token") };
  }
  try {
    return { ok: true, context: await authenticateAccount(request) };
  } catch (error) {
    if (!header) return { ok: false, message: SIGN_IN_NEEDED, challenge: bearerChallenge(base, path) };
    return { ok: false, message: error instanceof Error ? error.message : TOKEN_REFUSED, challenge: bearerChallenge(base, path, "invalid_token") };
  }
}
