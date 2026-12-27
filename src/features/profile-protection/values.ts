import { displayLines, hourLines, type ProtectedField } from "@/platform/google-business/location-fields";
import { dateFormatter } from "@/platform/i18n/dates";

export type Translate = (key: string, values?: Record<string, string | number | Date>) => string;

const DAY_INDEX: Record<string, number> = { MONDAY: 0, TUESDAY: 1, WEDNESDAY: 2, THURSDAY: 3, FRIDAY: 4, SATURDAY: 5, SUNDAY: 6 };

function dayName(day: string, locale: string): string {
  const index = DAY_INDEX[day] ?? 0;
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 5 + index)));
}

export function valueLines(field: ProtectedField, raw: unknown, locale: string, t: Translate): string[] {
  if (field === "hours") {
    const byDay = new Map<string, string[]>();
    for (const h of hourLines(raw)) byDay.set(h.day, [...(byDay.get(h.day) ?? []), `${h.opens}–${h.closes}`]);
    return [...byDay.entries()].map(([day, spans]) => `${dayName(day, locale)} ${spans.join(", ")}`);
  }
  if (field === "openStatus") {
    return displayLines(field, raw).map((code) => (["OPEN", "CLOSED_TEMPORARILY", "CLOSED_PERMANENTLY"].includes(code) ? t(`openStatus.${code}`) : code));
  }
  return displayLines(field, raw);
}

export function dateText(date: Date | null, locale: string, withTime = true): string | null {
  if (!date) return null;
  return dateFormatter(locale, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(date);
}

export function reasonText(t: Translate, code: string | null, detail: string | null): string {
  if (detail) return detail;
  const known = ["token", "permissao", "api_desligada", "limite", "recusado", "nao_encontrado", "indisponivel", "no_google", "no_profile", "balance", "busy", "off", "wait", "interrupted", "failed", "role"];
  return t(`error.${code && known.includes(code) ? code : "failed"}`);
}
