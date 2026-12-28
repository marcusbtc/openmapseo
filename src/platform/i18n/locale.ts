export const LOCALES = ["en", "pt-BR", "es"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_COOKIE = "openmapseo-locale";

const LOCALE_COOKIE_SECONDS = 60 * 60 * 24 * 365;

export function localeCookie(locale: Locale, secure: boolean): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_SECONDS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function savedLocale(read: (name: string) => string | undefined): string | undefined {
  return read(LOCALE_COOKIE);
}

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

export function parseLocale(value: string | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function htmlLanguage(locale: string): string {
  return locale === "pt-BR" ? "pt" : locale;
}

export function cookieLocale(cookieHeader: string): Locale {
  const prefix = `${LOCALE_COOKIE}=`;
  const saved = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return parseLocale(saved?.slice(prefix.length));
}

export function cookieLanguage(cookieHeader: string): string {
  return htmlLanguage(cookieLocale(cookieHeader));
}
