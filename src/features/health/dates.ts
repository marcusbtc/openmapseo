import { dateFormatter } from "@/platform/i18n/dates";

export function day(iso: string, locale: string): string {
  const [year, month, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, d, 12)));
}

export function dateTime(date: Date, locale: string): string {
  return dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}

export function readingDay(date: Date): string {
  const parts = dateFormatter("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const value = (kind: string) => parts.find((p) => p.type === kind)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}
