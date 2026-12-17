import type { ConnectableNetwork } from "@/features/connections/catalog";

export const OAUTH_TARGETS = ["google-empresa"] as const;
export type OAuthTarget = (typeof OAUTH_TARGETS)[number];

export function isOAuthTarget(value: unknown): value is OAuthTarget {
  return typeof value === "string" && (OAUTH_TARGETS as readonly string[]).includes(value);
}

export const NETWORK_FOR_TARGET: Record<OAuthTarget, ConnectableNetwork> = {
  "google-empresa": "GOOGLE_BUSINESS",
};

export const TARGET_FOR_NETWORK: Record<ConnectableNetwork, OAuthTarget> = {
  GOOGLE_BUSINESS: "google-empresa",
};

export function callbackPath(target: OAuthTarget): string {
  return `/api/app/connect/${target}/callback`;
}

export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export const BUSINESS_PROFILE_SCOPE = "https://www.googleapis.com/auth/business.manage";

const CANONICAL_HOST_FLAG = "oauth_base";

export function canonicalHostRedirect(requestUrl: string, forwardedHost: string | null, canonicalBase: string): string | null {
  const current = new URL(requestUrl);
  const canonical = new URL(canonicalBase);
  if (current.searchParams.get(CANONICAL_HOST_FLAG) === "1") return null;
  const host = (forwardedHost?.split(",")[0].trim() || current.host).toLowerCase();
  if (host === canonical.host.toLowerCase()) return null;
  const destination = new URL(current.pathname, canonical);
  destination.searchParams.set(CANONICAL_HOST_FLAG, "1");
  return destination.toString();
}
