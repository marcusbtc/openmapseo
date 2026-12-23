import { knownBusinessCountry, type BusinessPlace } from "@/features/businesses/region";

import { COUNTRIES } from "./maps";

export type LeadDefaults = { country: string; city: string; term?: string };

export function screenCountry(locale: string): string {
  if (locale.startsWith("es")) return "PY";
  if (locale.startsWith("en")) return "US";
  return "BR";
}

export function leadDefaults(business: (BusinessPlace & { city: string | null }) | null, locale: string): LeadDefaults {
  const country = business ? knownBusinessCountry(business) : null;
  return {
    country: country && COUNTRIES.some((c) => c.id === country) ? country : screenCountry(locale),
    city: business?.city?.trim() ?? "",
  };
}
