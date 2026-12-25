import { domainOf, sameSite, normal, AI_COUNTRIES, type AiCountry } from "@/features/ai-overview/read";
import { resultHost } from "@/platform/dataforseo/serp-item";

export { isAiCountry as isCountry, AI_COUNTRIES as COUNTRIES, type AiCountry as Country } from "@/features/ai-overview/read";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const integer = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

export const ORGANIC_QUEUE = { post: "serp/google/organic/task_post", get: "serp/google/organic/task_get/advanced/" } as const;

export const DEPTH = 50;

export const QUOTED_SERP_COST_MICRO = 3_000;

export const MAX_KEYWORDS = 10;
export const MAX_KEYWORD_LENGTH = 120;
const MAX_AHEAD = 3;

const SHARED_HOSTS = [
  "facebook.com",
  "fb.com",
  "instagram.com",
  "linktr.ee",
  "linkedin.com",
  "tiktok.com",
  "youtube.com",
  "twitter.com",
  "x.com",
  "wa.me",
  "whatsapp.com",
  "sites.google.com",
  "business.site",
  "g.page",
  "google.com",
  "goo.gl",
  "ifood.com.br",
  "booking.com",
  "tripadvisor.com",
  "tripadvisor.com.br",
  "doctoralia.com.br",
  "yelp.com",
];

export function measurableDomain(site: string | null): string | null {
  const domain = domainOf(site);
  if (!domain) return null;
  return SHARED_HOSTS.some((h) => domain === h || domain.endsWith(`.${h}`)) ? null : domain;
}

export const DEVICES = ["desktop", "mobile"] as const;
export type Device = (typeof DEVICES)[number];

export function isDevice(v: unknown): v is Device {
  return typeof v === "string" && (DEVICES as readonly string[]).includes(v);
}

export function serpTask(keyword: string, country: AiCountry, device: Device): Record<string, unknown> {
  const { local, language } = AI_COUNTRIES[country];
  return { keyword, location_name: local, language_code: language, device, depth: DEPTH };
}

export function clearKeywords(input: readonly unknown[]): string[] {
  const views = new Set<string>();
  const output: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const keyword = raw.replace(/\s+/g, " ").trim().slice(0, MAX_KEYWORD_LENGTH).trim();
    const key = normal(keyword);
    if (!key || views.has(key)) continue;
    views.add(key);
    output.push(keyword);
    if (output.length >= MAX_KEYWORDS) break;
  }
  return output;
}

export type Front = { domain: string; rank: number };

export type RankReading = {
  rank: number | null;
  url: string | null;
  title: string | null;
  ahead: Front[];
};

function firstResult(body: unknown): Obj | null {
  const task = list(obj(body).tasks)[0];
  const r = task ? list(task.result)[0] : undefined;
  return r ?? null;
}

export function taskStatus(body: unknown): number | null {
  const task = list(obj(body).tasks)[0];
  return task && typeof task.status_code === "number" ? task.status_code : null;
}

export function readSerp(body: unknown, site: string): RankReading | null {
  const r = firstResult(body);
  if (!r) return null;
  const organicItems = list(r.items)
    .filter((i) => i.type === "organic")
    .map((i, index) => ({
      rank: integer(i.rank_group) ?? index + 1,
      domain: domainOf(resultHost(i)),
      url: str(i.url),
      title: str(i.title),
    }))
    .sort((a, b) => a.rank - b.rank);
  const mine = organicItems.find((o) => o.domain !== null && sameSite(o.domain, site)) ?? null;
  const ahead: Front[] = [];
  const seenItems = new Set<string>();
  for (const o of organicItems) {
    if (mine && o.rank >= mine.rank) break;
    if (!o.domain || seenItems.has(o.domain) || sameSite(o.domain, site)) continue;
    seenItems.add(o.domain);
    ahead.push({ domain: o.domain, rank: o.rank });
    if (ahead.length >= MAX_AHEAD) break;
  }
  return { rank: mine?.rank ?? null, url: mine?.url ?? null, title: mine?.title ?? null, ahead: ahead };
}

export function parseExtra(v: unknown): { title: string | null; ahead: Front[] } {
  const o = obj(v);
  const ahead = list(o.ahead).flatMap((f) => {
    const domain = str(f.domain);
    const rank = integer(f.rank);
    return domain && rank ? [{ domain, rank }] : [];
  });
  return { title: str(o.title), ahead: ahead.slice(0, MAX_AHEAD) };
}

export type Point = { checkedAt: Date; rank: number | null };

export type RankRow = {
  keyword: string;
  country: AiCountry;
  device: Device;
  current: RankReading;
  checkedAt: Date;
  previous: number | null | undefined;
  best: number | null;
  history: Point[];
};

const MAX_POINTS = 12;

export type CachedReading = {
  keyword: string;
  country: AiCountry;
  device: Device;
  rank: number | null;
  url: string | null;
  title: string | null;
  ahead: Front[];
  checkedAt: Date;
};

export function buildRows(readings: readonly CachedReading[]): RankRow[] {
  const groups = new Map<string, CachedReading[]>();
  for (const l of readings) {
    const key = `${normal(l.keyword)}|${l.country}|${l.device}`;
    const g = groups.get(key) ?? [];
    g.push(l);
    groups.set(key, g);
  }
  const rows: RankRow[] = [];
  for (const g of groups.values()) {
    const order = [...g].sort((a, b) => b.checkedAt.getTime() - a.checkedAt.getTime());
    const latest = order[0];
    const ranks = order.map((l) => l.rank).filter((p): p is number => p !== null);
    rows.push({
      keyword: latest.keyword,
      country: latest.country,
      device: latest.device,
      current: { rank: latest.rank, url: latest.url, title: latest.title, ahead: latest.ahead },
      checkedAt: latest.checkedAt,
      previous: order.length > 1 ? order[1].rank : undefined,
      best: ranks.length ? Math.min(...ranks) : null,
      history: order
        .slice(0, MAX_POINTS)
        .reverse()
        .map((l) => ({ checkedAt: l.checkedAt, rank: l.rank })),
    });
  }
  return rows.sort((a, b) => b.checkedAt.getTime() - a.checkedAt.getTime() || a.keyword.localeCompare(b.keyword));
}

export type Change = { type: "subiu" | "caiu"; houses: number } | { type: "entrou" | "saiu" } | null;

export function change(current: number | null, previous: number | null | undefined): Change {
  if (previous === undefined) return null;
  if (current === null && previous === null) return null;
  if (previous === null) return { type: "entrou" };
  if (current === null) return { type: "saiu" };
  if (current === previous) return null;
  return current < previous ? { type: "subiu", houses: previous - current } : { type: "caiu", houses: current - previous };
}

export type RankSummary = {
  keywords: number;
  media: number | null;
  top3: number;
  top10: number;
  outside: number;
  rose: number;
  dropped: number;
};

export function summarize(rows: readonly RankRow[]): RankSummary {
  const found = rows.map((l) => l.current.rank).filter((p): p is number => p !== null);
  const changes = rows.map((l) => change(l.current.rank, l.previous));
  return {
    keywords: rows.length,
    media: found.length ? Math.round((found.reduce((s, p) => s + p, 0) / found.length) * 10) / 10 : null,
    top3: found.filter((p) => p <= 3).length,
    top10: found.filter((p) => p <= 10).length,
    outside: rows.length - found.length,
    rose: changes.filter((m) => m?.type === "subiu" || m?.type === "entrou").length,
    dropped: changes.filter((m) => m?.type === "caiu" || m?.type === "saiu").length,
  };
}

export function band(rank: number | null): "r1" | "r2" | "r3" | "r4" {
  if (rank === null || rank > 20) return "r4";
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  return "r3";
}

export function urlPath(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return decodeURI(u.pathname) || "/";
  } catch {
    return null;
  }
}

export function suggestKeywords(models: readonly string[], category: string | null, city: string | null): string[] {
  if (!category) return [];
  const cat = category.trim().toLowerCase();
  return clearKeywords(models.filter((m) => city || !/\{(cidade|city)\}/.test(m)).map((m) => m.replace(/\{(categoria|category)\}/, cat).replace(/\{(cidade|city)\}/, city?.trim() ?? "").trim()));
}
