import { knownBusinessCountry, type BusinessPlace } from "@/features/businesses/region";
import { screenCountry } from "@/features/leads/defaults";

export function searchPlace(business: (BusinessPlace & { city: string | null }) | null, locale: string): { country: string; city: string } {
  return {
    country: (business ? knownBusinessCountry(business) : null) ?? screenCountry(locale),
    city: business?.city?.trim() ?? "",
  };
}
