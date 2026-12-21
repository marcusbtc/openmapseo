import { localizedPath } from "@/features/site/locale-route";
import type { Locale } from "@/platform/i18n/locale";

export const EMAIL_LINK_PAGE = "/login/link";
export const EMAIL_LINK_ENDPOINT = "/api/auth/sign-in/magic-link";
export const EMAIL_ERROR_SOURCE = "email";

export type EmailLinkError = "expired" | "failed";

export type EmailLinkLimit = { bucket: string; max: number; windowMs: number };

const QUARTER_HOUR = 15 * 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export const EMAIL_LINK_LIMITS = {
  ip: { bucket: "email-link-ip", max: 10, windowMs: QUARTER_HOUR },
  ipDay: { bucket: "email-link-ip-day", max: 40, windowMs: DAY },
  mailbox: { bucket: "email-link-mailbox", max: 3, windowMs: QUARTER_HOUR },
  mailboxDay: { bucket: "email-link-mailbox-day", max: 10, windowMs: DAY },
  newPeople: { bucket: "email-link-new-people", max: 100, windowMs: HOUR },
} as const satisfies Record<string, EmailLinkLimit>;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(email) ? email : null;
}

const DOTLESS_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function mailboxOf(email: string): string {
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1).toLowerCase();
  const local = email.slice(0, at).toLowerCase().split("+")[0]!;
  return DOTLESS_DOMAINS.has(domain) ? `${local.replaceAll(".", "")}@gmail.com` : `${local}@${domain}`;
}

export function emailLinkError(value: string | string[] | null | undefined): EmailLinkError | null {
  const code = Array.isArray(value) ? value[0] : value;
  if (!code) return null;
  return code === "INVALID_TOKEN" ? "expired" : "failed";
}

export function signInLinkUrl(base: string, token: string, locale: Locale): string {
  const url = new URL(localizedPath(EMAIL_LINK_PAGE, locale), base);
  url.searchParams.set("token", token);
  return url.toString();
}

export function readLinkToken(value: string | string[] | undefined): string | null {
  const token = Array.isArray(value) ? value[0] : value;
  return token && /^[A-Za-z0-9]{16,128}$/.test(token) ? token : null;
}

export const EMAIL_LINK_BUSY = "email_link_busy";
