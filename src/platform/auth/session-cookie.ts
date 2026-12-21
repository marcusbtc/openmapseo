export const AUTH_COOKIE_PREFIX = "openmapseo";

export const SIGNED_IN_COOKIE = "openmapseo-signed-in";

export const SIGNED_IN_SECONDS = 60 * 60 * 24 * 30;

const SESSION_COOKIES = [`${AUTH_COOKIE_PREFIX}.session_token`, `__Secure-${AUTH_COOKIE_PREFIX}.session_token`];

export type SignedInHint = "set" | "clear" | "keep";

export function hasSessionCookie(hasCookie: (name: string) => boolean): boolean {
  return SESSION_COOKIES.some(hasCookie);
}

export function signedInHint(hasCookie: (name: string) => boolean, hint: string | undefined): SignedInHint {
  if (hasSessionCookie(hasCookie)) return hint === "1" ? "keep" : "set";
  return hint === undefined ? "keep" : "clear";
}
