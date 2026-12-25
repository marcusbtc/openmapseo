import { quote } from "@/features/gbp/prices";
import { businessesFromBody, mapsBody, MAPS_LEADS } from "@/features/leads/maps";
import { taskFailed } from "@/platform/dataforseo/queue";

import { countryLanguage, countryLocation, isSearchCountry } from "./countries";

export const BUSINESS_SEARCH_LIMIT = 5;
const RESULTS_READ = 20;

export type BusinessQuery = { name: string; city: string; country: string };

export type BusinessMatch = { id: string; name: string; address: string; category: string; rating: number | null; reviewCount: number };

type SearchReference = `business-search:${string}`;

export type BusinessSearchDeps = {
  credentials: () => boolean;
  balance: (accountId: string) => Promise<number>;
  cityCenter: (country: string, city: string) => Promise<{ latitude: number; longitude: number } | null>;
  call: (endpoint: string, body: unknown[]) => Promise<{ ok: boolean; body: unknown }>;
  spend: (accountId: string, reference: SearchReference) => Promise<{ ok: true; charged: number } | { ok: false; balance: number }>;
};

export type BusinessSearchResult =
  | { ok: true; matches: BusinessMatch[]; charged: number }
  | { ok: false; code: "invalid" | "no_access" | "api" }
  | { ok: false; code: "balance"; balance: number; price: number };

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

export function businessSearchReference(key: string): SearchReference {
  return `business-search:${key}`;
}

export function businessSearchPrice(): number {
  return quote("businessSearch");
}

export async function searchBusinesses(accountId: string, query: BusinessQuery, key: string, deps: BusinessSearchDeps): Promise<BusinessSearchResult> {
  const name = query.name.replace(/\s+/g, " ").trim();
  const city = query.city.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 120 || !city || city.length > 80 || !isSearchCountry(query.country) || !KEY.test(key)) return { ok: false, code: "invalid" };
  if (!deps.credentials()) return { ok: false, code: "no_access" };
  const price = businessSearchPrice();
  const balance = await deps.balance(accountId);
  if (balance < price) return { ok: false, code: "balance", balance, price };
  const center = await deps.cityCenter(query.country, city).catch(() => null);
  const location = countryLocation(query.country);
  if (!center && location === null) return { ok: true, matches: [], charged: 0 };
  const body = mapsBody({ term: name, city, language: countryLanguage(query.country), depth: RESULTS_READ, where: center ?? { location: location! } });
  const answer = await deps.call(MAPS_LEADS, body).catch(() => ({ ok: false, body: null }));
  if (!answer.ok || taskFailed(answer.body)) return { ok: false, code: "api" };
  const matches = businessesFromBody(answer.body, BUSINESS_SEARCH_LIMIT, query.country).items.map((b) => ({
    id: b.placeId ?? b.id.replace(/^cid:/, ""),
    name: b.name,
    address: b.address,
    category: b.category,
    rating: b.rating,
    reviewCount: b.reviewCount,
  }));
  if (!matches.length) return { ok: true, matches: [], charged: 0 };
  const spent = await deps.spend(accountId, businessSearchReference(key));
  if (!spent.ok) return { ok: false, code: "balance", balance: spent.balance, price };
  return { ok: true, matches, charged: spent.charged };
}
