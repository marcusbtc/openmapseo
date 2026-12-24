import { z } from "zod";

import { foldKey, termKey, spaces, type City, type GoogleAdsSource } from "./types";

export const ENDPOINT_VOLUME = "keywords_data/google_ads/search_volume/live";
export const IDEAS_ENDPOINT = "keywords_data/google_ads/keywords_for_keywords/live";
const locationsEndpoint = (country: string) => `keywords_data/google_ads/locations/${country.toLowerCase()}`;

export const MAX_IDEAS = 20;
const MAX_KEYWORDS = 1000;
const MAX_LETTERS = 80;
const MAX_TERMS = 10;
const ACCEPTED_KEYWORD = /^[\p{L}\p{N}\s'&.-]+$/u;

export type CallResponse = { readonly ok: boolean; readonly corpo: unknown; readonly erro?: string | null };
export type Call = (endpoint: string, body?: unknown) => Promise<CallResponse>;

export class SourceFailure extends Error {
  constructor(
    readonly motivo: "local" | "provedor",
    message: string,
  ) {
    super(message);
    this.name = "FalhaFonte";
  }
}

export type LocalAds = { readonly codigo: number; readonly nivel: "cidade" | "pais" };

const taskSchema = z.object({
  status_code: z.number(),
  status_message: z.string().optional(),
  result: z.array(z.unknown()).nullable().optional(),
});
const bodySchema = z.object({ tasks: z.array(taskSchema).min(1) });

export function taskResult(response: CallResponse): unknown[] {
  if (!response.ok) throw new SourceFailure("provedor", response.erro ?? "DataForSEO falhou");
  const body = bodySchema.safeParse(response.corpo);
  if (!body.success) throw new SourceFailure("provedor", "resposta sem tarefa");
  const task = body.data.tasks[0]!;
  if (task.status_code !== 20000) throw new SourceFailure("provedor", task.status_message ?? `tarefa ${task.status_code}`);
  return task.result ?? [];
}

const localSchema = z.object({
  location_code: z.number().int(),
  location_name: z.string(),
  location_type: z.string().nullable().optional(),
  country_iso_code: z.string().nullable().optional(),
});

const CITY_KINDS = new Set(["City", "Municipality"]);

export function chooseLocation(list: readonly unknown[], city: string, country: string): LocalAds | null {
  const target = foldKey(city);
  const iso = country.toUpperCase();
  const locations = list.flatMap((item) => {
    const l = localSchema.safeParse(item);
    return l.success && (l.data.country_iso_code ?? "").toUpperCase() === iso ? [l.data] : [];
  });
  const cities = locations.filter((l) => CITY_KINDS.has(l.location_type ?? "") && foldKey(l.location_name.split(",")[0] ?? "") === target);
  const shortest = Math.min(...cities.map((l) => l.location_name.split(",").length));
  const plain = cities.filter((l) => l.location_type === "City" && l.location_name.split(",").length === shortest);
  const chosen = cities.length === 1 ? cities : plain;
  if (chosen.length === 1) return { codigo: chosen[0]!.location_code, nivel: "cidade" };
  const localCountry = locations.find((l) => l.location_type === "Country");
  return localCountry ? { codigo: localCountry.location_code, nivel: "pais" } : null;
}

export function acceptedKeywords(keywords: readonly string[]): string[] {
  const views = new Set<string>();
  const output: string[] = [];
  for (const raw of keywords) {
    const keyword = spaces(raw);
    if (!keyword || keyword.length > MAX_LETTERS || keyword.split(" ").length > MAX_TERMS || !ACCEPTED_KEYWORD.test(keyword)) continue;
    const key = termKey(keyword);
    if (views.has(key)) continue;
    views.add(key);
    output.push(keyword);
    if (output.length === MAX_KEYWORDS) break;
  }
  return output;
}

export type DataForSeoSourceDeps = {
  readonly chamar: Call;
  readonly pais: string;
  readonly idioma: string;
  readonly locationsCache?: Map<string, readonly unknown[]>;
  readonly onResolveLocation?: (local: LocalAds) => void;
};

export type CitySource = GoogleAdsSource & {
  related(keywords: readonly string[], city: City): Promise<unknown[]>;
};

export function dataForSeoSource(deps: DataForSeoSourceDeps): CitySource {
  const locations = new Map<string, Promise<LocalAds>>();

  async function countryList(): Promise<readonly unknown[]> {
    const country = deps.pais.toUpperCase();
    const stored = deps.locationsCache?.get(country);
    if (stored) return stored;
    const list = taskResult(await deps.chamar(locationsEndpoint(country)));
    deps.locationsCache?.set(country, list);
    return list;
  }

  function localDe(city: City): Promise<LocalAds> {
    const key = foldKey(city);
    let local = locations.get(key);
    if (!local) {
      local = countryList().then((list) => {
        const finding = chooseLocation(list, city, deps.pais);
        if (!finding) throw new SourceFailure("local", `país ${deps.pais} fora do Google Ads`);
        deps.onResolveLocation?.(finding);
        return finding;
      });
      locations.set(key, local);
    }
    return local;
  }

  async function ask(endpoint: string, keywords: readonly string[], city: City, extra: Record<string, unknown> = {}) {
    if (keywords.length === 0) return [];
    const local = await localDe(city);
    return taskResult(
      await deps.chamar(endpoint, [{ keywords, location_code: local.codigo, language_code: deps.idioma, ...extra }]),
    );
  }

  return {
    async volume(input) {
      return ask(ENDPOINT_VOLUME, acceptedKeywords(input.palavras), input.cidade);
    },
    async ideas(input) {
      const service = spaces(input.service);
      const ideas = await ask(IDEAS_ENDPOINT, acceptedKeywords([service, `${service} ${input.cidade}`]), input.cidade, {
        sort_by: "search_volume",
      });
      return ideas.slice(0, MAX_IDEAS);
    },
    async related(keywords, city) {
      return ask(IDEAS_ENDPOINT, acceptedKeywords(keywords), city, { sort_by: "search_volume" });
    },
  };
}
