import type { PriceItem } from "@/features/gbp/prices";

import type { Sentiment } from "./mentions";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export const AI_ENGINES = ["google", "ai_mode", "chatgpt", "gemini", "claude", "perplexity"] as const;
export type MotorIa = (typeof AI_ENGINES)[number];

export const GRID_ENGINES = ["google", "ai_mode"] as const satisfies readonly MotorIa[];
export type GridEngine = (typeof GRID_ENGINES)[number];

export function isGridEngine(v: unknown): v is GridEngine {
  return typeof v === "string" && (GRID_ENGINES as readonly string[]).includes(v);
}

export const ENGINE_PRICE_ITEM: Record<MotorIa, PriceItem> = {
  google: "visaoIaBusca",
  ai_mode: "visaoIaBusca",
  chatgpt: "visaoIaBusca",
  gemini: "visaoIaBusca",
  claude: "aiAnswerClaude",
  perplexity: "aiAnswerPerplexity",
};

const QUOTED_MICRO: Record<MotorIa, number> = { google: 2_000, ai_mode: 4_000, chatgpt: 4_000, gemini: 4_000, claude: 30_000, perplexity: 7_000 };

export function engineQuotedMicro(motor: MotorIa): number {
  return QUOTED_MICRO[motor];
}

export function ehMotorIa(v: unknown): v is MotorIa {
  return typeof v === "string" && (AI_ENGINES as readonly string[]).includes(v);
}

export const AI_COUNTRIES = {
  BR: { local: "Brazil", language: "pt" },
  PT: { local: "Portugal", language: "pt" },
  PY: { local: "Paraguay", language: "es" },
  AR: { local: "Argentina", language: "es" },
  MX: { local: "Mexico", language: "es" },
  ES: { local: "Spain", language: "es" },
  US: { local: "United States", language: "en" },
} as const;
export type AiCountry = keyof typeof AI_COUNTRIES;

export function isAiCountry(v: unknown): v is AiCountry {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(AI_COUNTRIES, v);
}

const ENDPOINTS_IA: Record<MotorIa, string> = {
  google: "serp/google/organic/live/advanced",
  ai_mode: "serp/google/ai_mode/live/advanced",
  chatgpt: "ai_optimization/chat_gpt/llm_scraper/live/advanced",
  gemini: "ai_optimization/gemini/llm_scraper/live/advanced",
  claude: "ai_optimization/claude/llm_responses/live",
  perplexity: "ai_optimization/perplexity/llm_responses/live",
};

export const CLAUDE_MODEL = "claude-haiku-4-5";
export const PERPLEXITY_MODEL = "sonar";
const ANSWER_TOKENS = 700;
const ORGANIC_RADIUS = 200;
const AI_MODE_ZOOM = 14;

export const MAX_SEARCHES = 5;
export const MAX_SEARCH_LENGTH = 120;
const MAX_TEXT = 6_000;
const MAX_SOURCES = 12;
const MAX_CITED = 12;

export type AiPlace = { point?: { latitude: number; longitude: number }; city?: string | null };

const coordinate = (point: { latitude: number; longitude: number }, tail: string) => `${point.latitude.toFixed(7)},${point.longitude.toFixed(7)},${tail}`;

export function aiRequest(motor: MotorIa, search: string, country: AiCountry, place: AiPlace = {}): { endpoint: string; corpo: unknown } {
  const { local, language } = AI_COUNTRIES[country];
  const endpoint = ENDPOINTS_IA[motor];
  if (motor === "google") {
    const where = place.point ? { location_coordinate: coordinate(place.point, String(ORGANIC_RADIUS)) } : { location_name: local };
    return { endpoint, corpo: [{ keyword: search, ...where, language_code: language, device: "desktop", depth: 10, load_async_ai_overview: true }] };
  }
  if (motor === "ai_mode") {
    const where = place.point ? { location_coordinate: coordinate(place.point, `${AI_MODE_ZOOM}z`) } : { location_name: local };
    return { endpoint, corpo: [{ keyword: search, ...where, language_code: language }] };
  }
  if (motor === "claude") {
    const city = place.city?.trim();
    return {
      endpoint,
      corpo: [{ user_prompt: search, model_name: CLAUDE_MODEL, max_output_tokens: ANSWER_TOKENS, web_search: true, force_web_search: true, web_search_country_iso_code: country, ...(city ? { web_search_city: city } : {}) }],
    };
  }
  if (motor === "perplexity") {
    return { endpoint, corpo: [{ user_prompt: search, model_name: PERPLEXITY_MODEL, max_output_tokens: ANSWER_TOKENS, web_search_country_iso_code: country }] };
  }
  const forced = motor === "chatgpt" ? { force_web_search: true } : {};
  return { endpoint, corpo: [{ keyword: search, location_name: local, language_code: language, ...forced }] };
}

export function clearSearches(input: readonly unknown[]): string[] {
  const views = new Set<string>();
  const output: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const search = raw.replace(/\s+/g, " ").trim().slice(0, MAX_SEARCH_LENGTH).trim();
    const key = normal(search);
    if (!key || views.has(key)) continue;
    views.add(key);
    output.push(search);
    if (output.length >= MAX_SEARCHES) break;
  }
  return output;
}

export function normal(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const SUFFIXES = /\b(ltda|me|eireli|epp|s ?a|sas|srl|inc|llc)$/;

export function nameForms(name: string): string[] {
  const parts = [name, name.split(/\s[-–—|·:]\s|\s\(/)[0] ?? name];
  const shapes = new Set<string>();
  for (const p of parts) {
    const n = normal(p).replace(SUFFIXES, "").trim();
    if (n.replace(/\s/g, "").length >= 4) shapes.add(n);
  }
  return [...shapes];
}

export function mentionsName(text: string, name: string): boolean {
  const target = ` ${normal(text)} `;
  return nameForms(name).some((shape) => target.includes(` ${shape} `));
}

export function domainOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./i, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

export function sameSite(domain: string | null, site: string | null): boolean {
  const a = domainOf(domain);
  const b = domainOf(site);
  if (!a || !b) return false;
  return a === b || a.endsWith(`.${b}`);
}

type Source = { domain: string; url: string | null; title: string | null };

export type AiReading = {
  hasAnswer: boolean;
  text: string;
  sources: Source[];
  others: string[];
  cited: boolean;
  siteIsSource: boolean;
  mentions?: string[];
  position?: number | null;
  sentiment?: Sentiment | null;
  sentence?: string | null;
};

const SENTIMENT_VALUES: readonly string[] = ["positive", "neutral", "negative"];

type Profile = { name: string; site: string | null };

function sourcesOf(rawItems: Obj[]): Source[] {
  const byDomain = new Map<string, Source>();
  for (const f of rawItems) {
    const url = str(f.url);
    const domain = domainOf(str(f.domain) ?? url);
    if (!domain || byDomain.has(domain)) continue;
    byDomain.set(domain, { domain: domain, url, title: str(f.title) ?? str(f.source) ?? str(f.source_name) });
    if (byDomain.size >= MAX_SOURCES) break;
  }
  return [...byDomain.values()];
}

function othersOf(names: Array<string | null>, profile: Profile): string[] {
  const seenItems = new Set<string>();
  const output: string[] = [];
  for (const name of names) {
    const clean = name?.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 80) continue;
    const key = normal(clean);
    if (!key || seenItems.has(key) || mentionsName(clean, profile.name)) continue;
    seenItems.add(key);
    output.push(clean);
    if (output.length >= MAX_CITED) break;
  }
  return output;
}

export function negritos(markdown: string): string[] {
  const output: string[] = [];
  for (const m of markdown.matchAll(/\*\*([^*\n]{2,80})\*\*/g)) {
    const t = m[1].trim().replace(/[.,;]$/, "");
    if (!t || /[:?]$/.test(t) || !/^[\p{Lu}\p{N}]/u.test(t) || t.split(/\s+/).length > 6) continue;
    output.push(t);
  }
  return output;
}

const truncate = (t: string) => (t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT).trimEnd()}…` : t);

function resultado0(body: unknown): Obj | null {
  const task = list(obj(body).tasks)[0];
  const r = task ? list(task.result)[0] : undefined;
  return r ?? null;
}

export function taskStatus(body: unknown): number | null {
  const task = list(obj(body).tasks)[0];
  return task && typeof task.status_code === "number" ? task.status_code : null;
}

export function readGoogle(body: unknown, profile: Profile): AiReading | null {
  const r = resultado0(body);
  if (!r) return null;
  const aio = list(r.items).find((i) => i.type === "ai_overview");
  if (!aio) return { hasAnswer: false, text: "", sources: [], others: [], cited: false, siteIsSource: false };
  const elements = list(aio.items);
  const markdown = str(aio.markdown) ?? elements.map((e) => str(e.markdown) ?? [str(e.title), str(e.text)].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
  const refs = [...list(aio.references), ...elements.flatMap((e) => list(e.references))];
  const sources = sourcesOf(refs);
  return {
    hasAnswer: markdown.length > 0 || sources.length > 0,
    text: truncate(markdown),
    sources: sources,
    others: othersOf(negritos(markdown), profile),
    cited: mentionsName(markdown, profile.name),
    siteIsSource: sources.some((f) => sameSite(f.domain, profile.site)),
  };
}

export function readAssistant(body: unknown, profile: Profile): AiReading | null {
  const r = resultado0(body);
  if (!r) return null;
  const items = list(r.items);
  const markdown =
    str(r.markdown) ??
    items
      .map((i) => str(i.markdown) ?? str(i.text))
      .filter((t): t is string => t !== null)
      .join("\n\n");
  const sources = sourcesOf([...list(r.sources), ...items.flatMap((i) => list(i.sources))]);
  const brands = [...list(r.brand_entities), ...items.flatMap((i) => list(i.brand_entities))].map((b) => str(b.title));
  const locations = items.filter((i) => typeof i.type === "string" && /local_business/.test(i.type)).flatMap((i) => list(i.items).map((e) => str(e.title)));
  const named = [...brands, ...locations].some((n) => n !== null && mentionsName(n, profile.name));
  return {
    hasAnswer: markdown.length > 0,
    text: truncate(markdown),
    sources: sources,
    others: othersOf([...locations, ...brands], profile),
    cited: named || mentionsName(markdown, profile.name),
    siteIsSource: sources.some((f) => sameSite(f.domain, profile.site)),
  };
}

export function readModelAnswer(body: unknown, profile: Profile): AiReading | null {
  const r = resultado0(body);
  if (!r) return null;
  const sections = list(r.items)
    .filter((i) => i.type === "message")
    .flatMap((i) => list(i.sections))
    .filter((s) => s.type === "text");
  const markdown = sections
    .map((s) => str(s.text))
    .filter((t): t is string => t !== null)
    .join("\n\n");
  const sources = sourcesOf(sections.flatMap((s) => list(s.annotations)));
  return {
    hasAnswer: markdown.length > 0,
    text: truncate(markdown),
    sources,
    others: othersOf(negritos(markdown), profile),
    cited: mentionsName(markdown, profile.name),
    siteIsSource: sources.some((f) => sameSite(f.domain, profile.site)),
  };
}

export function readResponse(motor: MotorIa, body: unknown, profile: Profile): AiReading | null {
  if (motor === "google" || motor === "ai_mode") return readGoogle(body, profile);
  if (motor === "claude" || motor === "perplexity") return readModelAnswer(body, profile);
  return readAssistant(body, profile);
}

export function parseReading(v: unknown): AiReading | null {
  const o = obj(v);
  if (typeof o.hasAnswer !== "boolean" || typeof o.text !== "string" || typeof o.cited !== "boolean" || typeof o.siteIsSource !== "boolean") return null;
  const sources = list(o.sources).flatMap((f) => {
    const domain = str(f.domain);
    return domain ? [{ domain, url: str(f.url), title: str(f.title) }] : [];
  });
  const others = Array.isArray(o.others) ? o.others.filter((x): x is string => typeof x === "string") : [];
  const base: AiReading = { hasAnswer: o.hasAnswer, text: o.text, sources, others, cited: o.cited, siteIsSource: o.siteIsSource };
  if (!Array.isArray(o.mentions)) return base;
  return {
    ...base,
    mentions: o.mentions.filter((x): x is string => typeof x === "string"),
    position: typeof o.position === "number" && Number.isInteger(o.position) && o.position > 0 ? o.position : null,
    sentiment: typeof o.sentiment === "string" && SENTIMENT_VALUES.includes(o.sentiment) ? (o.sentiment as Sentiment) : null,
    sentence: str(o.sentence),
  };
}

export type VerifiedRow = {
  busca: string;
  motor: MotorIa;
  ok: boolean;
  feitaEm: Date;
  leitura: AiReading | null;
};

export type AiSummary = {
  verificadas: number;
  comResposta: number;
  citado: number;
  siteFonte: number;
  mostCited: { nome: string; vezes: number } | null;
};

export function summarize(rows: readonly VerifiedRow[]): AiSummary {
  const goodOnes = rows.filter((l) => l.ok && l.leitura);
  const count = new Map<string, { nome: string; vezes: number }>();
  for (const l of goodOnes) {
    for (const name of new Set(l.leitura!.others)) {
      const key = normal(name);
      const current = count.get(key) ?? { nome: name, vezes: 0 };
      current.vezes += 1;
      count.set(key, current);
    }
  }
  const mostCited = [...count.values()].sort((a, b) => b.vezes - a.vezes || a.nome.localeCompare(b.nome))[0] ?? null;
  return {
    verificadas: goodOnes.length,
    comResposta: goodOnes.filter((l) => l.leitura!.hasAnswer).length,
    citado: goodOnes.filter((l) => l.leitura!.cited).length,
    siteFonte: goodOnes.filter((l) => l.leitura!.siteIsSource).length,
    mostCited,
  };
}

export function suggestSearches(models: readonly string[], category: string | null, city: string | null): string[] {
  if (!category) return [];
  const cat = category.trim().toLowerCase();
  return clearSearches(models.filter((m) => city || !/\{(cidade|city)\}/.test(m)).map((m) => m.replace(/\{(categoria|category)\}/, cat).replace(/\{(cidade|city)\}/, city?.trim() ?? "").trim()));
}
