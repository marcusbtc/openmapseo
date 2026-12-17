import { z } from "zod";

import type { CompetitorsReading } from "./model";

export const GAP_ENDPOINT = "dataforseo_labs/google/domain_intersection/live";
export const MAX_GAP_KEYWORDS = 100;

const PLATFORMS = [
  "facebook.com",
  "fb.com",
  "instagram.com",
  "whatsapp.com",
  "wa.me",
  "linktr.ee",
  "linkin.bio",
  "bio.link",
  "beacons.ai",
  "google.com",
  "g.page",
  "goo.gl",
  "business.site",
  "negocio.site",
  "wa.link",
  "ueniweb.com",
  "carrd.co",
  "webnode.page",
  "webnode.com.br",
  "site123.me",
  "blogspot.com",
  "youtube.com",
  "tiktok.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "bit.ly",
  "ifood.com.br",
  "booking.com",
  "tripadvisor.com",
  "tripadvisor.com.br",
  "doctoralia.com.br",
  "mercadolivre.com.br",
  "olx.com.br",
  "wixsite.com",
];

export function siteDomain(site: string | null | undefined): string | null {
  const raw = site?.trim();
  if (!raw) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return null;
  }
  host = host.toLowerCase().replace(/\.$/, "").replace(/^www\d*\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^[\d.]+$/.test(host)) return null;
  if (PLATFORMS.some((p) => host === p || host.endsWith(`.${p}`))) return null;
  return host;
}

export type CompetitorWithSite = { placeId: string; nome: string; posicao: number; dominio: string };

export function competitorsWithSite(reading: CompetitorsReading, ownDomain: string | null): CompetitorWithSite[] {
  const seenItems = new Set<string>(ownDomain ? [ownDomain] : []);
  const output: CompetitorWithSite[] = [];
  for (const c of reading.competitors) {
    const domain = siteDomain(c.site);
    if (!domain || seenItems.has(domain)) continue;
    seenItems.add(domain);
    output.push({ placeId: c.placeId, nome: c.name, posicao: c.rank, dominio: domain });
  }
  return output;
}

const LOCAL_LABS: Record<string, number> = {
  BR: 2076,
  PT: 2620,
  US: 2840,
  ES: 2724,
  MX: 2484,
  AR: 2032,
  CO: 2170,
  CL: 2152,
  PE: 2604,
  PY: 2600,
  UY: 2858,
  GB: 2826,
  CA: 2124,
};

export function localLabs(country: string): number | null {
  return LOCAL_LABS[country.trim().toUpperCase()] ?? null;
}

export function defaultLanguage(country: string): string {
  const iso = country.trim().toUpperCase();
  if (iso === "BR" || iso === "PT") return "pt";
  if (iso === "US" || iso === "GB" || iso === "CA") return "en";
  return "es";
}

export function gapRequest(input: { concorrente: string; voce: string; local: number; idioma: string }): unknown[] {
  return [
    {
      target1: input.concorrente,
      target2: input.voce,
      intersections: false,
      item_types: ["organic"],
      location_code: input.local,
      language_code: input.idioma,
      limit: MAX_GAP_KEYWORDS,
      order_by: ["keyword_data.keyword_info.search_volume,desc"],
    },
  ];
}

const numberOrNull = z.number().finite().nullable();

const keywordSchema = z.object({
  keyword: z.string().min(1),
  volume: numberOrNull,
  cpc: numberOrNull,
  difficulty: numberOrNull,
  rank: z.number().int().min(1).nullable(),
  url: z.string().nullable(),
});

const gapSchema = z.object({
  version: z.literal(1),
  yourDomain: z.string().min(1),
  competitorDomain: z.string().min(1),
  competitorName: z.string(),
  country: z.string(),
  total: z.number().int().min(0),
  keywords: z.array(keywordSchema).max(MAX_GAP_KEYWORDS),
});

export type GapKeyword = z.infer<typeof keywordSchema>;
export type GapReading = z.infer<typeof gapSchema>;

export function readGapJson(text: string): GapReading | null {
  try {
    const read = gapSchema.safeParse(JSON.parse(text));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

const num = z.number().finite().nullable().optional().catch(null);
const itemSchema = z.object({
  keyword_data: z.object({
    keyword: z.string(),
    keyword_info: z.object({ search_volume: num, cpc: num }).nullable().optional().catch(null),
    keyword_properties: z.object({ keyword_difficulty: num }).nullable().optional().catch(null),
  }),
  first_domain_serp_element: z
    .object({ rank_group: num, url: z.string().nullable().optional().catch(null) })
    .nullable()
    .optional()
    .catch(null),
});
const resultSchema = z.object({
  total_count: z.number().int().nullable().optional(),
  items: z.array(z.unknown()).nullable().optional(),
});

export function readGapResult(result: readonly unknown[]): { total: number; palavras: GapKeyword[] } {
  const r = resultSchema.safeParse(result[0]);
  if (!r.success) return { total: 0, palavras: [] };
  const views = new Set<string>();
  const keywords: GapKeyword[] = [];
  for (const raw of r.data.items ?? []) {
    const item = itemSchema.safeParse(raw);
    if (!item.success) continue;
    const kd = item.data.keyword_data;
    const keyword = kd.keyword.trim().replace(/\s+/g, " ");
    const key = keyword.toLowerCase();
    if (!keyword || views.has(key)) continue;
    views.add(key);
    const rank = item.data.first_domain_serp_element?.rank_group ?? null;
    keywords.push({
      keyword: keyword,
      volume: kd.keyword_info?.search_volume ?? null,
      cpc: kd.keyword_info?.cpc ?? null,
      difficulty: kd.keyword_properties?.keyword_difficulty ?? null,
      rank: typeof rank === "number" && Number.isInteger(rank) && rank >= 1 ? rank : null,
      url: item.data.first_domain_serp_element?.url ?? null,
    });
    if (keywords.length === MAX_GAP_KEYWORDS) break;
  }
  return { total: Math.max(r.data.total_count ?? 0, keywords.length), palavras: keywords };
}

export type DifficultyBand = "facil" | "media" | "dificil" | "semDado";

export const DIFFICULTY_ATTR: Record<DifficultyBand, string> = { facil: "easy", media: "medium", dificil: "hard", semDado: "no-data" };
export type RankBand = "top3" | "top10" | "top20" | "depois";

export function difficultyBand(d: number | null): DifficultyBand {
  if (d === null) return "semDado";
  if (d < 30) return "facil";
  if (d < 60) return "media";
  return "dificil";
}

function rankBand(p: number): RankBand {
  if (p <= 3) return "top3";
  if (p <= 10) return "top10";
  if (p <= 20) return "top20";
  return "depois";
}

export type GapSummary = {
  buscas: number;
  easy: number;
  easySearches: number;
  dificuldade: Record<DifficultyBand, number>;
  posicoes: Record<RankBand, number>;
  largestItems: GapKeyword[];
  highestVolume: number;
};

export function summarizeGap(keywords: readonly GapKeyword[], howMany = 10): GapSummary {
  const difficulty: Record<DifficultyBand, number> = { facil: 0, media: 0, dificil: 0, semDado: 0 };
  const ranks: Record<RankBand, number> = { top3: 0, top10: 0, top20: 0, depois: 0 };
  let searches = 0;
  let easySearches = 0;
  for (const p of keywords) {
    const v = p.volume ?? 0;
    searches += v;
    const band = difficultyBand(p.difficulty);
    difficulty[band]++;
    if (band === "facil") easySearches += v;
    if (p.rank !== null) ranks[rankBand(p.rank)]++;
  }
  const largestItems = [...keywords].filter((p) => (p.volume ?? 0) > 0).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)).slice(0, howMany);
  return {
    buscas: searches,
    easy: difficulty.facil,
    easySearches,
    dificuldade: difficulty,
    posicoes: ranks,
    largestItems,
    highestVolume: largestItems[0]?.volume ?? 0,
  };
}
