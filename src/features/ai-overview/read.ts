type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export const AI_ENGINES = ["google", "chatgpt", "gemini"] as const;
export type MotorIa = (typeof AI_ENGINES)[number];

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
  chatgpt: "ai_optimization/chat_gpt/llm_scraper/live/advanced",
  gemini: "ai_optimization/gemini/llm_scraper/live/advanced",
};

export const QUOTED_AI_COST_MICRO = 4_000;

export const MAX_SEARCHES = 5;
export const MAX_SEARCH_LENGTH = 120;
const MAX_TEXT = 6_000;
const MAX_SOURCES = 12;
const MAX_CITED = 12;

export function aiRequest(motor: MotorIa, search: string, country: AiCountry): { endpoint: string; corpo: unknown } {
  const { local, language } = AI_COUNTRIES[country];
  if (motor === "google") {
    return {
      endpoint: ENDPOINTS_IA.google,
      corpo: [{ keyword: search, location_name: local, language_code: language, device: "desktop", depth: 10, load_async_ai_overview: true }],
    };
  }
  return { endpoint: ENDPOINTS_IA[motor], corpo: [{ keyword: search, location_name: local, language_code: language, force_web_search: true }] };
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
};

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

export function readResponse(motor: MotorIa, body: unknown, profile: Profile): AiReading | null {
  return motor === "google" ? readGoogle(body, profile) : readAssistant(body, profile);
}

export function parseReading(v: unknown): AiReading | null {
  const o = obj(v);
  if (typeof o.hasAnswer !== "boolean" || typeof o.text !== "string" || typeof o.cited !== "boolean" || typeof o.siteIsSource !== "boolean") return null;
  const sources = list(o.sources).flatMap((f) => {
    const domain = str(f.domain);
    return domain ? [{ domain, url: str(f.url), title: str(f.title) }] : [];
  });
  const others = Array.isArray(o.others) ? o.others.filter((x): x is string => typeof x === "string") : [];
  return { hasAnswer: o.hasAnswer, text: o.text, sources, others, cited: o.cited, siteIsSource: o.siteIsSource };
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
