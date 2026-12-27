import { timingSafeEqual } from "node:crypto";

import { PASSWORD_MAX, PASSWORD_MIN } from "./password-length";

export { PASSWORD_MAX, PASSWORD_MIN };

export const LOCK_COOKIE = "report_unlock";
export const UNLOCK_TRIES = 5;
export const UNLOCK_TRIES_PER_REPORT = 60;
export const UNLOCK_WINDOW_MS = 15 * 60 * 1000;
const UNLOCK_SECONDS = 60 * 60 * 24 * 30;

export type Lockable = { id: string; passwordHash: string | null };
export type Sign = (data: string) => Promise<string> | string;

export function readPassword(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const length = [...raw].length;
  return length >= PASSWORD_MIN && length <= PASSWORD_MAX ? raw : null;
}

export function reportPath(token: string): string {
  return `/report/${encodeURIComponent(token)}`;
}

function payload(report: Lockable): string {
  return `report-unlock.${report.id}.${report.passwordHash ?? ""}`;
}

export async function unlockValue(sign: Sign, report: Lockable): Promise<string> {
  return sign(payload(report));
}

export async function isUnlocked(sign: Sign, report: Lockable, cookieValue: string | null | undefined): Promise<boolean> {
  if (!report.passwordHash) return true;
  if (!cookieValue) return false;
  const expected = Buffer.from(await unlockValue(sign, report));
  const sent = Buffer.from(cookieValue);
  return expected.length === sent.length && timingSafeEqual(expected, sent);
}

export function unlockCookie(token: string, secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: reportPath(token), maxAge: UNLOCK_SECONDS };
}

export type UnlockOutcome = "open" | "wrong" | "throttled";

export async function attemptUnlock(input: {
  passwordHash: string;
  password: unknown;
  throttled: () => boolean;
  verify: (password: string, stored: string) => Promise<boolean> | boolean;
}): Promise<UnlockOutcome> {
  if (input.throttled()) return "throttled";
  if (typeof input.password !== "string" || !input.password) return "wrong";
  return (await input.verify(input.password, input.passwordHash)) ? "open" : "wrong";
}
