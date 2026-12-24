import "server-only";

import { searchPlace } from "@/features/pre-analysis/search-place";
import { countryLocation } from "@/features/pre-analysis/countries";
import { db } from "@/platform/db/db";

import { cityOf, SEARCH_MARKETS, type City, type KeywordRequest, type SearchMarket } from "./types";
import { addressNeighborhood, commaSeparatedList, MAX_NEIGHBORHOODS } from "./variations";

export type KeywordFields = { market: string; country: string; service: string; synonyms: string; neighborhoods: string | undefined };

export type KeywordForm = { market: SearchMarket; city: City | null; country: string; service: string; synonyms: string; neighborhoods: string; request: KeywordRequest | null };

export function isOnlineSearch(market: string): boolean {
  return market === "online";
}

export async function keywordForm(accountId: string, profileId: string | null, fields: KeywordFields, locale: string): Promise<KeywordForm> {
  const profile = profileId ? await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { city: true, address: true, phone: true } }) : null;
  const city = cityOf(profile?.city ?? "");
  const market = SEARCH_MARKETS.find((known) => known === fields.market) ?? (city ? "local" : "online");
  const country = countryLocation(fields.country) === null ? searchPlace(profile, locale).country : fields.country;
  const fromAddress = city ? addressNeighborhood(profile?.address, city) : null;
  const neighborhoods = fields.neighborhoods === undefined ? (fromAddress ?? "") : fields.neighborhoods;
  const { service, synonyms } = fields;
  const form = { market, city, country, service, synonyms, neighborhoods };
  if (!service.trim()) return { ...form, request: null };
  if (market === "online") return { ...form, request: { product: service, country, synonyms: commaSeparatedList(synonyms) } };
  const request = city ? { service, perfil: { cidade: city, neighborhoods: commaSeparatedList(neighborhoods, MAX_NEIGHBORHOODS) }, synonyms: commaSeparatedList(synonyms) } : null;
  return { ...form, request };
}
