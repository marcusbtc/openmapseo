export const EMAIL_CODE_SEND_ENDPOINT = "/api/auth/email-code/send";
export const EMAIL_CODE_CHECK_ENDPOINT = "/api/auth/sign-in/email-otp";
export const EMAIL_CODE_BUSY = "email_code_busy";

export const EMAIL_CODE_LENGTH = 6;
export const EMAIL_CODE_SECONDS = 10 * 60;
export const EMAIL_CODE_TRIES = 3;

export type EmailCodeLimit = { bucket: string; max: number; windowMs: number };

const QUARTER_HOUR = 15 * 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export const EMAIL_CODE_LIMITS = {
  ip: { bucket: "email-code-ip", max: 10, windowMs: QUARTER_HOUR },
  ipDay: { bucket: "email-code-ip-day", max: 40, windowMs: DAY },
  mailbox: { bucket: "email-code-mailbox", max: 3, windowMs: QUARTER_HOUR },
  mailboxDay: { bucket: "email-code-mailbox-day", max: 10, windowMs: DAY },
  newPeople: { bucket: "email-code-new-people", max: 100, windowMs: HOUR },
  checkIp: { bucket: "email-code-check-ip", max: 20, windowMs: QUARTER_HOUR },
  checkIpDay: { bucket: "email-code-check-ip-day", max: 60, windowMs: DAY },
  checkMailbox: { bucket: "email-code-check-mailbox", max: 10, windowMs: QUARTER_HOUR },
} as const satisfies Record<string, EmailCodeLimit>;

const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(email) ? email : null;
}

const WHOLE_CODE = new RegExp(`(?:^|\\D)(\\d{${EMAIL_CODE_LENGTH}})(?!\\d)`);

export function readCode(value: string): string {
  return WHOLE_CODE.exec(value)?.[1] ?? value.replace(/\D/g, "").slice(0, EMAIL_CODE_LENGTH);
}

const DOTLESS_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function mailboxOf(email: string): string {
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1).toLowerCase();
  const local = email.slice(0, at).toLowerCase().split("+")[0]!;
  return DOTLESS_DOMAINS.has(domain) ? `${local.replaceAll(".", "")}@gmail.com` : `${local}@${domain}`;
}
