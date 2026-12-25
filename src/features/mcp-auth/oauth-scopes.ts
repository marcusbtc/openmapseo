import { ACCOUNT_SCOPES, GRANT_SCOPES, grantScopesOf, isAccountScope, offeredScopes, type AccountScope, type GrantScope } from "@/features/account-api/scopes";

export const OFFLINE_SCOPE = "offline_access";

const IGNORED_SCOPES = new Set(["offline_access", "openid", "profile", "email"]);

export function requestedScopes(raw: string | null | undefined, offered: readonly GrantScope[] = offeredScopes()): GrantScope[] | null {
  const words = (raw ?? "").split(/\s+/).filter(Boolean);
  const known = offered.filter((scope) => words.includes(scope));
  if (known.length > 0) return known;
  if (words.every((word) => IGNORED_SCOPES.has(word))) return [...ACCOUNT_SCOPES];
  return null;
}

export function shownScopes(value: unknown): GrantScope[] {
  const stored = grantScopesOf(value);
  return GRANT_SCOPES.filter((scope) => stored.includes(scope));
}

export function storedScopes(value: unknown): AccountScope[] {
  return shownScopes(value).filter(isAccountScope);
}

export function scopeSubset(raw: string | null | undefined, granted: readonly AccountScope[]): boolean {
  const words = (raw ?? "").split(/\s+/).filter(Boolean).filter((word) => !IGNORED_SCOPES.has(word));
  return words.every((word) => isAccountScope(word) && granted.includes(word));
}
