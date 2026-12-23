import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { db } from "@/platform/db/db";

import { ENDPOINT_VOLUME, IDEAS_ENDPOINT } from "./dataforseo";

export const MAIN_CITY = { name: "Curitiba", code: 101 };
export const SECOND_CITY = { name: "Londrina", code: 202 };

const LOCATIONS = [
  { location_code: 2076, location_name: "Brazil", location_type: "Country", country_iso_code: "BR" },
  ...[MAIN_CITY, SECOND_CITY].map((city) => ({ location_code: city.code, location_name: `${city.name},State of Parana,Brazil`, location_type: "City", country_iso_code: "BR" })),
];

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: i + 1, search_volume: 40 }));

export async function citiesOfBoth({ main, second }: Pick<TwoBusinesses, "main" | "second">): Promise<void> {
  await db.googleProfile.update({ where: { id: main }, data: { city: MAIN_CITY.name } });
  await db.googleProfile.update({ where: { id: second }, data: { city: SECOND_CITY.name } });
}

export function volumesPerCity(askedCities: number[]): typeof fetch {
  process.env.DATAFORSEO_LOGIN = "login";
  process.env.DATAFORSEO_PASSWORD = "password";
  return async (address, init) => {
    const url = String(address);
    const answer = (result: unknown[]) => Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task", status_code: 20000, cost: 0, result }] });
    if (url.includes("keywords_data/google_ads/locations")) return answer(LOCATIONS);
    if (!url.endsWith(ENDPOINT_VOLUME) && !url.endsWith(IDEAS_ENDPOINT)) throw new Error(`unexpected request to ${url}`);
    const [request] = JSON.parse(String(init?.body)) as [{ location_code: number; keywords: string[] }];
    askedCities.push(request.location_code);
    return answer(request.keywords.map((keyword) => ({ keyword: keyword.toLowerCase(), search_volume: 300, competition: "LOW", monthly_searches: MONTHS })));
  };
}
