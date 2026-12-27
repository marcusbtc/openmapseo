import { formatDate } from "@/platform/i18n/dates";

export const REPORT_LANGUAGES = ["pt-BR", "en", "es"] as const;
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

export function isLanguage(v: unknown): v is ReportLanguage {
  return typeof v === "string" && (REPORT_LANGUAGES as readonly string[]).includes(v);
}

const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isPeriod(v: unknown): v is string {
  return typeof v === "string" && PERIOD.test(v);
}

export function periodOf(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export function previousPeriod(d: Date): string {
  return periodOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)));
}

export function nextPeriod(period: string): string {
  return periodOf(periodBounds(period).end);
}

export function periodBounds(period: string): { start: Date; end: Date } {
  const m = PERIOD.exec(period);
  if (!m) throw new Error(`invalid period: ${period}`);
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  return { start: new Date(Date.UTC(year, month, 1)), end: new Date(Date.UTC(year, month + 1, 1)) };
}

export function monthName(period: string, language: ReportLanguage): string {
  const { start } = periodBounds(period);
  const text = new Intl.DateTimeFormat(language, { month: "long", year: "numeric", timeZone: "UTC" }).format(start);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const monthOnly = (period: string, language: ReportLanguage, month: "long" | "short") => new Intl.DateTimeFormat(language, { month, timeZone: "UTC" }).format(periodBounds(period).start).replace(/\.$/, "");

export const monthWord = (period: string, language: ReportLanguage) => monthOnly(period, language, "long");
export const shortMonth = (period: string, language: ReportLanguage) => monthOnly(period, language, "short");

export function shortDate(iso: string, language: ReportLanguage): string {
  return formatDate(iso, language, { day: "numeric", month: "short", year: "numeric" });
}

export function shortDay(day: string, language: ReportLanguage): string {
  return formatDate(`${day}T00:00:00Z`, language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
