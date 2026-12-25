const DOMAIN_COUNTRIES = {
  BR: { code: 2076, languageCode: "pt" },
  PY: { code: 2600, languageCode: "es" },
  AR: { code: 2032, languageCode: "es" },
  UY: { code: 2858, languageCode: "es" },
  CL: { code: 2152, languageCode: "es" },
  MX: { code: 2484, languageCode: "es" },
  CO: { code: 2170, languageCode: "es" },
  PT: { code: 2620, languageCode: "pt" },
  ES: { code: 2724, languageCode: "es" },
  US: { code: 2840, languageCode: "en" },
} as const;
export type DomainCountry = keyof typeof DOMAIN_COUNTRIES;
export const DOMAIN_COUNTRY_LIST = Object.keys(DOMAIN_COUNTRIES) as DomainCountry[];

export function isDomainCountry(v: unknown): v is DomainCountry {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(DOMAIN_COUNTRIES, v);
}

export const DOMAIN_ENDPOINTS = {
  visao: "dataforseo_labs/google/domain_rank_overview/live",
  paginas: "dataforseo_labs/google/relevant_pages/live",
  resumo: "backlinks/summary/live",
  lista: "backlinks/backlinks/live",
} as const;
export type DomainPart = keyof typeof DOMAIN_ENDPOINTS;

const MAX_PAGES = 10;
const MAX_BACKLINKS = 50;

export const QUOTED_COST_MICRO: Record<DomainPart, number> = {
  visao: 10_100,
  paginas: 10_000 + MAX_PAGES * 100,
  resumo: 20_030,
  lista: 20_000 + MAX_BACKLINKS * 30,
};

export const NO_SIGNATURE_STATUS = 40204;

export function normalizeDomain(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw || raw.length > 300) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return null;
  }
  host = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (host.length < 4 || host.length > 253) return null;
  const labels = host.split(".");
  if (labels.length < 2) return null;
  const tld = labels[labels.length - 1]!;
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return null;
  return labels.every((r) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(r)) ? host : null;
}

export type DomainRequest = { part: DomainPart; endpoint: string; corpo: unknown };

export function overviewRequests(domain: string, country: DomainCountry): DomainRequest[] {
  const { code, languageCode } = DOMAIN_COUNTRIES[country];
  const base = { target: domain, location_code: code, language_code: languageCode };
  return [
    { part: "visao", endpoint: DOMAIN_ENDPOINTS.visao, corpo: [base] },
    { part: "paginas", endpoint: DOMAIN_ENDPOINTS.paginas, corpo: [{ ...base, limit: MAX_PAGES, order_by: ["metrics.organic.etv,desc"] }] },
  ];
}

export function backlinksRequests(domain: string): DomainRequest[] {
  return [
    { part: "resumo", endpoint: DOMAIN_ENDPOINTS.resumo, corpo: [{ target: domain, rank_scale: "one_hundred", internal_list_limit: 1 }] },
    {
      part: "lista",
      endpoint: DOMAIN_ENDPOINTS.lista,
      corpo: [{ target: domain, mode: "one_per_domain", rank_scale: "one_hundred", limit: MAX_BACKLINKS, order_by: ["domain_from_rank,desc"] }],
    },
  ];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x): x is Obj => Boolean(x) && typeof x === "object" && !Array.isArray(x)) : []);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const numberOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown, max = 500): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function taskStatus(body: unknown): number | null {
  const task = list(obj(body).tasks)[0];
  return task && typeof task.status_code === "number" ? task.status_code : null;
}

export function overallStatus(body: unknown): number | null {
  const code = obj(body).status_code;
  return typeof code === "number" ? code : null;
}

function firstResult(body: unknown): Obj | null {
  const task = list(obj(body).tasks)[0];
  if (!task) return null;
  return list(task.result)[0] ?? null;
}

export type OrganicOverview = {
  traffic: number;
  keywords: number;
  top3: number;
  top10: number;
  usdValue: number;
  newKeywords: number;
  lostKeywords: number;
  paidKeywords: number;
};

export type DomainPage = { url: string; traffic: number; keywords: number; top3: number };

export type OverviewReading = { organic: OrganicOverview; pages: DomainPage[] };

export function readOverview(body: unknown): OrganicOverview | null {
  const r = firstResult(body);
  if (!r) return null;
  const item = list(r.items)[0];
  const org = obj(obj(item?.metrics).organic);
  const paid = obj(obj(item?.metrics).paid);
  return {
    traffic: Math.round(num(org.etv)),
    keywords: num(org.count),
    top3: num(org.pos_1) + num(org.pos_2_3),
    top10: num(org.pos_1) + num(org.pos_2_3) + num(org.pos_4_10),
    usdValue: Math.round(num(org.estimated_paid_traffic_cost)),
    newKeywords: num(org.is_new),
    lostKeywords: num(org.is_lost),
    paidKeywords: num(paid.count),
  };
}

export function readPages(body: unknown): DomainPage[] {
  const r = firstResult(body);
  if (!r) return [];
  return list(r.items)
    .map((i) => {
      const org = obj(obj(i.metrics).organic);
      return { url: text(i.page_address, 1000), traffic: Math.round(num(org.etv)), keywords: num(org.count), top3: num(org.pos_1) + num(org.pos_2_3) };
    })
    .filter((p) => /^https?:\/\//i.test(p.url))
    .slice(0, MAX_PAGES);
}

export type Backlink = {
  domain: string;
  url: string;
  target: string;
  anchor: string;
  dofollow: boolean;
  strength: number | null;
  firstSeen: string | null;
  spam: number | null;
};

export type BacklinksReading = {
  authority: number;
  backlinks: number;
  domains: number;
  nofollowDomains: number;
  broken: number;
  spam: number | null;
  since: string | null;
  items: Backlink[];
};

export function listIsWhole(reading: BacklinksReading): boolean {
  return reading.items.length < MAX_BACKLINKS && (reading.items.length > 0 || reading.domains === 0);
}

export function readBacklinksSummary(body: unknown): Omit<BacklinksReading, "items"> | null {
  const r = firstResult(body);
  if (!r) return null;
  return {
    authority: Math.round(num(r.rank)),
    backlinks: num(r.backlinks),
    domains: num(r.referring_domains),
    nofollowDomains: num(r.referring_domains_nofollow),
    broken: num(r.broken_backlinks),
    spam: numberOrNull(r.backlinks_spam_score),
    since: text(r.first_seen, 40) || null,
  };
}

function url(v: unknown): string {
  const s = text(v, 1000);
  return /^https?:\/\//i.test(s) ? s : "";
}

export function readBacklinksList(body: unknown): Backlink[] {
  const r = firstResult(body);
  if (!r) return [];
  return list(r.items)
    .map((i) => ({
      domain: text(i.domain_from, 253),
      url: url(i.url_from),
      target: url(i.url_to),
      anchor: text(i.anchor, 200),
      dofollow: i.dofollow === true,
      strength: numberOrNull(i.domain_from_rank),
      firstSeen: text(i.first_seen, 40) || null,
      spam: numberOrNull(i.backlink_spam_score),
    }))
    .filter((b) => b.domain && b.url)
    .slice(0, MAX_BACKLINKS);
}

export function apiDate(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v.replace(" ", "T").replace(/ \+00:00$/, "Z"));
  return Number.isNaN(d.getTime()) ? null : d;
}
