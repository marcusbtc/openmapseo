export const APP_TIME_ZONE = "America/Sao_Paulo";

export function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, { timeZone: APP_TIME_ZONE, ...options });
}

export function formatDate(date: Date | string | number, locale: string, options: Intl.DateTimeFormatOptions): string {
  return dateFormatter(locale, options).format(new Date(date));
}

const ISO_PARTS: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset" };

const isoFormats = new Map<string, Intl.DateTimeFormat>();

function isoFormat(timeZone: string): Intl.DateTimeFormat {
  const format = isoFormats.get(timeZone) ?? new Intl.DateTimeFormat("en-US", { ...ISO_PARTS, timeZone });
  isoFormats.set(timeZone, format);
  return format;
}

export function isoInZone(date: Date, timeZone: string = APP_TIME_ZONE): string {
  const parts = Object.fromEntries(isoFormat(timeZone).formatToParts(date).map((part) => [part.type, part.value]));
  const offset = (parts.timeZoneName ?? "GMT").replace("GMT", "") || "+00:00";
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

export function capitalizeFirst(text: string, locale: string): string {
  const first = text.charAt(0);
  return first ? first.toLocaleUpperCase(locale) + text.slice(1) : text;
}
