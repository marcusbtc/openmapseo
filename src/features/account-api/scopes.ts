import { SERVES_INSTALLS } from "@/platform/hosted/role";

export const ACCOUNT_SCOPES = ["read", "write", "run", "billing"] as const;

export const INSTALL_SCOPE = "install";

export const GRANT_SCOPES = [...ACCOUNT_SCOPES, INSTALL_SCOPE] as const;

export type AccountScope = (typeof ACCOUNT_SCOPES)[number];
export type GrantScope = (typeof GRANT_SCOPES)[number];

export function offeredScopes(servesInstalls = SERVES_INSTALLS): readonly GrantScope[] {
  return servesInstalls ? GRANT_SCOPES : ACCOUNT_SCOPES;
}

export function isAccountScope(value: string): value is AccountScope {
  return (ACCOUNT_SCOPES as readonly string[]).includes(value);
}

function isGrantScope(value: unknown): value is GrantScope {
  return (GRANT_SCOPES as readonly unknown[]).includes(value);
}

export function grantScopesOf(value: unknown): GrantScope[] {
  return Array.isArray(value) ? [...new Set(value.filter(isGrantScope))] : [];
}

export function scopesOf(key: { scopes: unknown }): AccountScope[] {
  return grantScopesOf(key.scopes).filter(isAccountScope);
}
