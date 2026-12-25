import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/platform/i18n/locale";
import { SITE_REDIRECTS, SITE_ROOTS } from "@/platform/public-site/pages";

export const LANGUAGE_HEADER = "x-openmapseo-locale";

const PREFIXES: Record<Locale, string> = {
  en: "",
  "pt-BR": "/pt",
  es: "/es",
};

const ROOTS: readonly string[] = ["login", "signup", ...SITE_ROOTS];

export function localizedRoute(path: string): boolean {
  if (path === "/") return true;
  const first = path.split("/")[1] ?? "";
  return ROOTS.includes(first);
}

export function splitLanguage(path: string): { locale: Locale; rest: string } | null {
  for (const locale of LOCALES) {
    const prefix = PREFIXES[locale];
    if (!prefix) continue;
    if (path === prefix || path === `${prefix}/`) return { locale, rest: "/" };
    if (path.startsWith(`${prefix}/`)) return { locale, rest: path.slice(prefix.length) };
  }
  return null;
}

export function localizedPath(path: string, locale: Locale): string {
  const cutoff = path.search(/[?#]/);
  const route = cutoff === -1 ? path : path.slice(0, cutoff);
  const suffix = cutoff === -1 ? "" : path.slice(cutoff);
  const base = splitLanguage(route)?.rest ?? route;
  if (locale === DEFAULT_LOCALE || !localizedRoute(base)) return `${base}${suffix}`;
  return `${base === "/" ? PREFIXES[locale] : `${PREFIXES[locale]}${base}`}${suffix}`;
}

export function legacyRedirect(path: string, preferred: Locale = DEFAULT_LOCALE): string | null {
  const separated = splitLanguage(path);
  const route = (separated?.rest ?? path).replace(/(.)\/+$/, "$1");
  const target = SITE_REDIRECTS[route];
  return target ? localizedPath(target, separated?.locale ?? preferred) : null;
}

export function switchedPath(path: string, locale: Locale): string | null {
  const base = splitLanguage(path)?.rest ?? path;
  return localizedRoute(base) ? localizedPath(base, locale) : null;
}
