import { ACCOUNT_SCOPES, isAccountScope, type AccountScope } from "@/features/account-api/scopes";

export const OFFLINE_SCOPE = "offline_access";

const IGNORED_SCOPES = new Set(["offline_access", "openid", "profile", "email"]);

export function requestedScopes(raw: string | null | undefined): AccountScope[] | null {
  const words = (raw ?? "").split(/\s+/).filter(Boolean);
  const known = ACCOUNT_SCOPES.filter((scope) => words.includes(scope));
  if (known.length > 0) return known;
  if (words.every((word) => IGNORED_SCOPES.has(word))) return [...ACCOUNT_SCOPES];
  return null;
}

export function storedScopes(value: unknown): AccountScope[] {
  if (!Array.isArray(value)) return [];
  return ACCOUNT_SCOPES.filter((scope) => value.some((item) => typeof item === "string" && isAccountScope(item) && item === scope));
}

export function scopeSubset(raw: string | null | undefined, granted: readonly AccountScope[]): boolean {
  const words = (raw ?? "").split(/\s+/).filter(Boolean).filter((word) => !IGNORED_SCOPES.has(word));
  return words.every((word) => isAccountScope(word) && granted.includes(word));
}
