export const ACCOUNT_SCOPES = ["read", "write", "run", "billing"] as const;

export type AccountScope = (typeof ACCOUNT_SCOPES)[number];

export function isAccountScope(value: string): value is AccountScope {
  return (ACCOUNT_SCOPES as readonly string[]).includes(value);
}

export function scopesOf(key: { scopes: unknown }): AccountScope[] {
  if (!Array.isArray(key.scopes)) return [];
  return [...new Set(key.scopes.filter((scope): scope is AccountScope => typeof scope === "string" && isAccountScope(scope)))];
}
