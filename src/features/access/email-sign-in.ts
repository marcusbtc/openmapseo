export const EMAIL_LINK_PAGE = "/login/link";
export const EMAIL_LINK_ENDPOINT = "/api/auth/sign-in/magic-link";
export const EMAIL_ERROR_SOURCE = "email";

export type EmailLinkError = "expired" | "failed";

export type EmailLinkLimit = { bucket: string; max: number; windowMs: number };

export const EMAIL_LINK_LIMITS = {
  address: { bucket: "email-link-address", max: 3, windowMs: 15 * 60_000 },
  ip: { bucket: "email-link-ip", max: 10, windowMs: 15 * 60_000 },
} as const satisfies Record<string, EmailLinkLimit>;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(email) ? email : null;
}

export function emailLinkError(value: string | string[] | null | undefined): EmailLinkError | null {
  const code = Array.isArray(value) ? value[0] : value;
  if (!code) return null;
  return code === "INVALID_TOKEN" ? "expired" : "failed";
}

export function signInLinkUrl(base: string, token: string): string {
  const url = new URL(EMAIL_LINK_PAGE, base);
  url.searchParams.set("token", token);
  return url.toString();
}

export function readLinkToken(value: string | string[] | undefined): string | null {
  const token = Array.isArray(value) ? value[0] : value;
  return token && /^[A-Za-z0-9]{16,128}$/.test(token) ? token : null;
}

export const EMAIL_LINK_BUSY = "email_link_busy";
