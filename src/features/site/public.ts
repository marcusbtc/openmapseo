import { LOCALES, parseLocale, type Locale } from "@/platform/i18n/locale";

import { localizedPath } from "@/platform/i18n/locale-route";

export function publicOrigin(): string {
  for (const raw of [process.env.NEXT_PUBLIC_SITE_URL, process.env.APP_URL]) {
    const value = raw?.trim();
    if (value && /^https?:\/\/\S+$/.test(value)) return value.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

export function canonico(route: string): string {
  return `${publicOrigin()}${route}`;
}

export function localizedCanonical(route: string, locale: string): string {
  return canonico(localizedPath(route, parseLocale(locale)));
}

const OG_LOCALES: Record<Locale, string> = { en: "en_US", "pt-BR": "pt_BR", es: "es_ES" };

const OG_IMAGE_SIZE = { width: 1200, height: 630 };

export function ogImagePath(route: string, locale: string): string {
  return `/og/${parseLocale(locale)}${route === "/" ? "" : route}`;
}

export function pageOpenGraph(route: string, locale: string, page: { title: string; description?: string; type?: "website" | "article" }) {
  const language = parseLocale(locale);
  return {
    title: page.title,
    ...(page.description ? { description: page.description } : {}),
    url: localizedCanonical(route, language),
    siteName: "Open Map SEO",
    type: page.type ?? "website",
    locale: OG_LOCALES[language],
    alternateLocale: LOCALES.filter((other) => other !== language).map((other) => OG_LOCALES[other]),
    images: [{ url: canonico(ogImagePath(route, language)), ...OG_IMAGE_SIZE, type: "image/png", alt: page.title }],
  };
}
