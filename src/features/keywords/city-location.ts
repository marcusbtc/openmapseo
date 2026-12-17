import "server-only";

import { dataForSeoCredentials } from "@/features/engines/store";
import { microUsd } from "@/features/gbp/money";
import { callDataForSeo } from "@/platform/dataforseo/client";

import { chooseLocation } from "./dataforseo";

const LISTS = new Map<string, Promise<readonly unknown[]>>();

async function countryList(country: string): Promise<readonly unknown[]> {
  const credentials = dataForSeoCredentials();
  if (!credentials) return [];
  const response = await callDataForSeo(
    { endpoint: `keywords_data/google_ads/locations/${country.toLowerCase()}`, body: null, quotedCostMicroUsd: microUsd(0), metodo: "GET" },
    { fetch, login: credentials.login, password: credentials.senha },
  );
  const tasks = (response.body as { tasks?: { result?: unknown }[] } | null)?.tasks;
  const result = Array.isArray(tasks) ? tasks[0]?.result : null;
  if (!response.registro.ok || !Array.isArray(result) || result.length === 0) throw new Error("locations unavailable");
  return result;
}

export async function cityLocationCode(country: string, city: string): Promise<number | null> {
  const iso = country.toUpperCase();
  let list = LISTS.get(iso);
  if (!list) {
    list = countryList(iso);
    LISTS.set(iso, list);
    list.catch(() => LISTS.delete(iso));
  }
  try {
    const found = chooseLocation(await list, city, iso);
    return found?.nivel === "cidade" ? found.codigo : null;
  } catch {
    return null;
  }
}
