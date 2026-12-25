import { createHash } from "node:crypto";

import { ACCOUNT_SCOPES, offeredScopes, type GrantScope } from "@/features/account-api/scopes";

import { OFFLINE_SCOPE, requestedScopes } from "./oauth-scopes";
import { acceptedResources } from "./resource";
import { redirectUriMatches } from "./redirect-uri";

export const AGENT_SCOPES = [...ACCOUNT_SCOPES, OFFLINE_SCOPE] as const;

export const AGENT_TOKEN_PREFIXES = { access: "omsat_", refresh: "omsrt_" } as const;

export const AGENT_TOKEN_SECONDS = { access: 60 * 60, refresh: 30 * 24 * 60 * 60, code: 5 * 60 } as const;

export type AgentRules = {
  scopes: string[];
  resources: string[];
  redirectAllowed(registered: readonly string[], requested: string): boolean;
  hashToken(token: string): string;
};

export function hashAgentToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function agentRules(base: string, offered: readonly GrantScope[] = offeredScopes()): AgentRules {
  return { scopes: [...offered, OFFLINE_SCOPE], resources: acceptedResources(base), redirectAllowed: redirectUriMatches, hashToken: hashAgentToken };
}

export function withOfflineScope(scope: string | null, offered: readonly GrantScope[] = offeredScopes()): string | null {
  const known = requestedScopes(scope, offered);
  return known ? [...known, OFFLINE_SCOPE].join(" ") : scope;
}
