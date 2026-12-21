import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/platform/i18n/locale";

export const LANGUAGE_HEADER = "x-openmapseo-locale";

const PREFIXES: Record<Locale, string> = {
  en: "",
  "pt-BR": "/pt",
  es: "/es",
};

const HREFLANG: Record<Locale, string> = {
  en: "en",
  "pt-BR": "pt-BR",
  es: "es",
};

const ROOTS = ["features", "pricing", "docs", "blog", "demo", "privacy", "terms", "signup", "login", "tools"] as const;

export function localizedRoute(path: string): boolean {
  if (path === "/") return true;
  const first = path.split("/")[1] ?? "";
  return (ROOTS as readonly string[]).includes(first);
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

export function prefixLocale(prefix: string | undefined): Locale | null {
  if (!prefix) return DEFAULT_LOCALE;
  const separated = splitLanguage(`/${prefix}`);
  return separated?.rest === "/" ? separated.locale : null;
}

export function localizedPath(path: string, locale: Locale): string {
  const cutoff = path.search(/[?#]/);
  const route = cutoff === -1 ? path : path.slice(0, cutoff);
  const suffix = cutoff === -1 ? "" : path.slice(cutoff);
  const base = splitLanguage(route)?.rest ?? route;
  if (locale === DEFAULT_LOCALE || !localizedRoute(base)) return `${base}${suffix}`;
  return `${base === "/" ? PREFIXES[locale] : `${PREFIXES[locale]}${base}`}${suffix}`;
}

const LEGACY: Record<string, string> = {
  "/google-business-profile": "/",
  "/features/whatsapp": "/features/reviews",
  "/docs/whatsapp": "/docs/getting-started",
};

export function legacyRedirect(path: string, preferred: Locale = DEFAULT_LOCALE): string | null {
  const separated = splitLanguage(path);
  const route = (separated?.rest ?? path).replace(/(.)\/+$/, "$1");
  const target = LEGACY[route];
  return target ? localizedPath(target, separated?.locale ?? preferred) : null;
}

export function switchedPath(path: string, locale: Locale): string | null {
  const base = splitLanguage(path)?.rest ?? path;
  return localizedRoute(base) ? localizedPath(base, locale) : null;
}

export function alternateLanguages(origin: string, route: string): Record<string, string> {
  const output: Record<string, string> = {};
  for (const locale of LOCALES) output[HREFLANG[locale]] = `${origin}${localizedPath(route, locale)}`;
  output["x-default"] = `${origin}${route}`;
  return output;
}
