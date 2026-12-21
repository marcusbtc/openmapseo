import type { Locale } from "@/platform/i18n/locale";

import { localizedCanonical } from "./public";
import { pageName } from "./reading";
import { searchText } from "./search-text";

const CALCULATOR = "/tools/review-goal";

function trail(route: string): string[] {
  const parts = route.split("/").filter(Boolean);
  return ["/", ...parts.map((_, index) => `/${parts.slice(0, index + 1).join("/")}`)];
}

export function breadcrumbJsonLd(route: string, locale: Locale) {
  if (route === "/" || !pageName(route, locale)) return null;
  const steps = trail(route).flatMap((step) => {
    const name = pageName(step, locale);
    return name ? [{ name, item: localizedCanonical(step, locale) }] : [];
  });
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: steps.map((step, index) => ({ "@type": "ListItem", position: index + 1, ...step })),
  };
}

export function reviewCalculatorJsonLd(locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: pageName(CALCULATOR, locale),
    description: searchText(CALCULATOR, locale)?.description,
    url: localizedCanonical(CALCULATOR, locale),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Any",
    inLanguage: locale,
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
}
