import type { MetadataRoute } from "next";

import { LOCALES } from "@/platform/i18n/locale";
import { localizedPath } from "@/features/site/locale-route";
import { updatedAt, languagesOf, publicOrigin, publicRoutes } from "@/features/site/public";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = publicOrigin();
  return publicRoutes().flatMap((route) => {
    const lastModified = updatedAt(route);
    const languages = languagesOf(route);
    return LOCALES.map((locale): MetadataRoute.Sitemap[number] => ({
      url: `${origin}${localizedPath(route, locale)}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: "monthly",
      priority: route === "/demo" ? 1 : 0.7,
      alternates: { languages },
    }));
  });
}
