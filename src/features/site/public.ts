import { LOCALES, parseLocale, type Locale } from "@/platform/i18n/locale";
import { localizedPath, alternateLanguages } from "./locale-route";
import { listPrice, type PriceItem } from "@/features/gbp/prices";

import { SLUGS } from "./resources";

export const DOCS = ["getting-started", "extension", "whatsapp", "mcp", "agent-setup", "automation", "looker-studio", "self-host"] as const;

export const POSTS = ["complete-your-profile", "pick-a-category", "approve-the-reply"] as const;

export const TOOLS = ["review-goal"] as const;

export type SlugTool = (typeof TOOLS)[number];

export function eTool(value: string): value is SlugTool {
  return (TOOLS as readonly string[]).includes(value);
}

export type SlugDoc = (typeof DOCS)[number];
export type SlugPost = (typeof POSTS)[number];

export const POST_UPDATED_AT: Record<SlugPost, string> = {
  "complete-your-profile": "2026-11-29",
  "pick-a-category": "2026-11-29",
  "approve-the-reply": "2026-11-29",
};

export const PUBLIC_COSTS = [
  { id: "quick", item: "preAnaliseRapida" },
  { id: "full", item: "preAnaliseCompleta" },
  { id: "categories", item: "categoriasPalavra" },
  { id: "reviews", item: "avaliacoesPor100" },
  { id: "point", item: "gradePonto" },
  { id: "pointPremium", item: "gradePontoPremium" },
  { id: "pointUltra", item: "gradePontoUltra" },
] as const satisfies ReadonlyArray<{ id: string; item: PriceItem }>;

export function eDoc(value: string): value is SlugDoc {
  return (DOCS as readonly string[]).includes(value);
}

export function ePost(value: string): value is SlugPost {
  return (POSTS as readonly string[]).includes(value);
}

export function publicCredits(id: (typeof PUBLIC_COSTS)[number]["id"]): number {
  const row = PUBLIC_COSTS.find((item) => item.id === id);
  if (!row) throw new Error(id);
  return listPrice(row.item);
}

export function publicRoutes(): string[] {
  return [
    "/demo",
    "/features",
    ...SLUGS.map((slug) => `/features/${slug}`),
    "/pricing",
    "/docs",
    ...DOCS.map((slug) => `/docs/${slug}`),
    "/blog",
    ...POSTS.map((slug) => `/blog/${slug}`),
    ...TOOLS.map((slug) => `/tools/${slug}`),
    "/",
    "/privacy",
    "/terms",
  ];
}

export function publicOrigin(): string {
  for (const raw of [process.env.NEXT_PUBLIC_SITE_URL, process.env.APP_URL]) {
    const value = raw?.trim();
    if (value && /^https?:\/\/\S+$/.test(value)) return value.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

export function updatedAt(route: string): string | undefined {
  const slug = route.startsWith("/blog/") ? route.slice("/blog/".length) : "";
  return ePost(slug) ? POST_UPDATED_AT[slug] : undefined;
}

export function canonico(route: string): string {
  return `${publicOrigin()}${route}`;
}

export function organization() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Open Map SEO",
    url: canonico("/"),
    logo: canonico("/icon.svg"),
  };
}

export function languagesOf(route: string): Record<string, string> {
  return alternateLanguages(publicOrigin(), route);
}

export function localizedCanonical(route: string, locale: string): string {
  return canonico(localizedPath(route, parseLocale(locale)));
}

const OG_LOCALES: Record<Locale, string> = { en: "en_US", "pt-BR": "pt_BR", es: "es_ES" };

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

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
