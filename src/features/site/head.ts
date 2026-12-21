import type { Locale } from "@/platform/i18n/locale";

import { languagesOf, localizedCanonical, pageOpenGraph } from "./public";

export type HeadTag = { element: "meta" | "link"; attributes: Record<string, string> };

export type PageHead = { title: string; tags: HeadTag[] };

const SITE_NAME = "Open Map SEO";

function sameAsNext(url: string): string {
  const parsed = new URL(url);
  return parsed.pathname === "/" && !parsed.search && !parsed.hash ? parsed.origin : url;
}

const meta = (key: "name" | "property", name: string, content: string): HeadTag => ({ element: "meta", attributes: { [key]: name, content } });

export function pageHead(route: string, locale: Locale, page: { title: string; description: string; type?: "website" | "article" }): PageHead {
  const og = pageOpenGraph(route, locale, page);
  const [image] = og.images;
  return {
    title: `${page.title} · ${SITE_NAME}`,
    tags: [
      meta("name", "description", page.description),
      meta("name", "robots", "index, follow"),
      { element: "link", attributes: { rel: "canonical", href: sameAsNext(localizedCanonical(route, locale)) } },
      ...Object.entries(languagesOf(route)).map(([hreflang, href]): HeadTag => ({ element: "link", attributes: { rel: "alternate", hreflang, href: sameAsNext(href) } })),
      meta("property", "og:title", og.title),
      meta("property", "og:description", page.description),
      meta("property", "og:url", sameAsNext(og.url)),
      meta("property", "og:site_name", og.siteName),
      meta("property", "og:locale", og.locale),
      meta("property", "og:image", image.url),
      meta("property", "og:image:type", image.type),
      meta("property", "og:image:width", String(image.width)),
      meta("property", "og:image:height", String(image.height)),
      meta("property", "og:image:alt", image.alt),
      ...og.alternateLocale.map((alternate) => meta("property", "og:locale:alternate", alternate)),
      meta("property", "og:type", og.type),
      meta("name", "twitter:card", "summary_large_image"),
      meta("name", "twitter:title", og.title),
      meta("name", "twitter:description", page.description),
      meta("name", "twitter:image", image.url),
      meta("name", "twitter:image:alt", image.alt),
      meta("name", "twitter:image:type", image.type),
      meta("name", "twitter:image:width", String(image.width)),
      meta("name", "twitter:image:height", String(image.height)),
    ],
  };
}
