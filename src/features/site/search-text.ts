import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { publicRoutes } from "./public";

const NEXT_ONLY = "/demo";

function searchKey(route: string): string | null {
  if (route === NEXT_ONLY || !publicRoutes().includes(route)) return null;
  const [section, slug] = route.split("/").filter(Boolean);
  if (!section) return "home";
  return slug ? `${section}Page.${slug}` : section;
}

export function searchText(route: string, locale: Locale): { title: string; description: string } | null {
  const key = searchKey(route);
  if (!key) return null;
  const t = translator(locale, `site.search.${key}`);
  return { title: t("title"), description: t("description") };
}
