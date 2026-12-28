export const INVITE_COOKIE = "oms_invite";
const INVITE_COOKIE_SECONDS = 15 * 60;
export const INVITE_COOKIE_OPTIONS = { path: "/", maxAge: INVITE_COOKIE_SECONDS, sameSite: "lax", httpOnly: true } as const;
export const LEGACY_SESSION_COOKIE = "app_sessao";

export function readCookie(header: string | null | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value) || null;
    } catch {
      return null;
    }
  }
  return null;
}
