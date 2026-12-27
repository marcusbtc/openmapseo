const MAX_EMAILS = 10;
export const DAY_MIN = 1;
export const DAY_MAX = 28;
const SEND_HOUR_UTC = 12;

export function nextSend(day: number, after: Date): Date {
  const d = Math.min(DAY_MAX, Math.max(DAY_MIN, Math.trunc(day)));
  const inThis = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), d, SEND_HOUR_UTC));
  if (inThis.getTime() > after.getTime()) return inThis;
  return new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth() + 1, d, SEND_HOUR_UTC));
}

const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]{2,}$/;

export type EmailsResult = { ok: true; emails: string[] } | { ok: false; error: "vazio" | "invalido" | "muitos" };

export function readEmails(text: unknown): EmailsResult {
  const parts = String(text ?? "")
    .split(/[\s,;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return { ok: false, error: "vazio" };
  if (parts.some((p) => p.length > 254 || !EMAIL.test(p))) return { ok: false, error: "invalido" };
  const emails = [...new Set(parts)];
  if (emails.length > MAX_EMAILS) return { ok: false, error: "muitos" };
  return { ok: true, emails };
}

export function readDay(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= DAY_MIN && n <= DAY_MAX ? n : null;
}
