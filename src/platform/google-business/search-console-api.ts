import { codeOf, googleCaller, lacksScope, type Fetch, type GoogleFailureCode } from "./google-request";
import { mostShownPages, searchFocus, type SearchFocus } from "./search-focus";

export const SC = "https://www.googleapis.com/webmasters/v3";

export type ScErrorCode = GoogleFailureCode | "escopo";

export class SearchConsoleError extends Error {
  constructor(readonly code: ScErrorCode) {
    super(code);
  }
}

export type ScProperty = { url: string; permission: string };
export type ScRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
type ScTotals = { clicks: number; impressions: number; ctr: number; position: number };

const DAY = 86_400_000;

export function scCode(status: number, body: unknown): ScErrorCode {
  return lacksScope(status, body) ? "escopo" : codeOf(status, body);
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function searchConsoleClient({ token, fetch }: { token: string; fetch?: Fetch }) {
  const ask = googleCaller({ token, fetch, timeoutMs: 20_000, cutAnswerIsEmpty: true, failed: ({ status, body }) => new SearchConsoleError(scCode(status, body)) });

  return {
    async properties(): Promise<ScProperty[]> {
      const j = (await ask("GET", `${SC}/sites`)) as { siteEntry?: Array<{ siteUrl?: unknown; permissionLevel?: unknown }> } | null;
      return (j?.siteEntry ?? [])
        .filter((s) => typeof s.siteUrl === "string")
        .map((s) => ({ url: s.siteUrl as string, permission: typeof s.permissionLevel === "string" ? s.permissionLevel : "" }));
    },
    async query(site: string, body: { startDate: string; endDate: string; dimensions?: string[]; rowLimit?: number }): Promise<ScRow[]> {
      const j = (await ask("POST", `${SC}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { dataState: "final", ...body })) as {
        rows?: Array<{ keys?: unknown[]; clicks?: unknown; impressions?: unknown; ctr?: unknown; position?: unknown }>;
      } | null;
      return (j?.rows ?? []).map((r) => ({
        keys: (r.keys ?? []).map(String),
        clicks: num(r.clicks),
        impressions: num(r.impressions),
        ctr: num(r.ctr),
        position: num(r.position),
      }));
    },
  };
}
export type SearchConsoleClient = ReturnType<typeof searchConsoleClient>;

const withoutWww = (h: string) => h.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");

function hostDo(site: string | null | undefined): string | null {
  const t = site?.trim();
  if (!t) return null;
  try {
    return withoutWww(new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname);
  } catch {
    return null;
  }
}

export function chooseProperty(props: ScProperty[], profileSite: string | null | undefined): ScProperty | null {
  const host = hostDo(profileSite);
  if (!host) return null;
  const validItems = props.filter((p) => p.permission !== "siteUnverifiedUser");
  const domain = validItems.find((p) => {
    if (!p.url.startsWith("sc-domain:")) return false;
    const d = withoutWww(p.url.slice("sc-domain:".length));
    return host === d || host.endsWith(`.${d}`);
  });
  if (domain) return domain;
  const prefix = validItems
    .filter((p) => /^https?:\/\//.test(p.url) && hostDo(p.url) === host)
    .sort((a, b) => Number(b.url.startsWith("https:")) - Number(a.url.startsWith("https:")) || a.url.length - b.url.length);
  return prefix[0] ?? null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const sumDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

export function scWindows(today: Date) {
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const end = sumDays(base, -3);
  const start = sumDays(end, -27);
  const previousEnd = sumDays(start, -1);
  const previousStart = sumDays(previousEnd, -27);
  const weeksStart = sumDays(end, -(12 * 7 - 1));
  return { start: isoDay(start), end: isoDay(end), previousStart: isoDay(previousStart), previousEnd: isoDay(previousEnd), weeksStart: isoDay(weeksStart) };
}

function totalsOf(rows: ScRow[]): ScTotals {
  const l = rows[0];
  return l ? { clicks: l.clicks, impressions: l.impressions, ctr: l.ctr, position: l.position } : { clicks: 0, impressions: 0, ctr: 0, position: 0 };
}

export function weeks(rows: ScRow[], weeksStart: string): Array<{ start: string; clicks: number; impressions: number }> {
  const t0 = Date.parse(`${weeksStart}T00:00:00Z`);
  const r = Array.from({ length: 12 }, (_, k) => ({ start: isoDay(new Date(t0 + k * 7 * DAY)), clicks: 0, impressions: 0 }));
  for (const l of rows) {
    const t = Date.parse(`${l.keys[0]}T00:00:00Z`);
    const k = Math.floor((t - t0) / (7 * DAY));
    if (k >= 0 && k < 12) {
      r[k].clicks += l.clicks;
      r[k].impressions += l.impressions;
    }
  }
  return r;
}

export type ScSearch = { query: string; clicks: number; impressions: number; ctr: number; position: number; positionBefore: number | null };
export type Highlight = { query: string; type: "pouco_clique" | "perdeu_posicao"; impressions: number; ctr: number; position: number; positionBefore: number | null };

export function mergeSearches(current: ScRow[], previous: ScRow[]): ScSearch[] {
  const before = new Map(previous.map((l) => [l.keys[0], l.position]));
  return current.map((l) => ({ query: l.keys[0], clicks: l.clicks, impressions: l.impressions, ctr: l.ctr, position: l.position, positionBefore: before.get(l.keys[0]) ?? null }));
}

export function highlights(searches: ScSearch[], max = 6): Highlight[] {
  const fewClicks = searches
    .filter((b) => b.impressions >= 50 && b.position <= 15 && b.ctr < 0.02)
    .sort((a, b) => b.impressions - a.impressions)
    .map((b): Highlight => ({ query: b.query, type: "pouco_clique", impressions: b.impressions, ctr: b.ctr, position: b.position, positionBefore: b.positionBefore }));
  const dropped = searches
    .filter((b) => b.positionBefore !== null && b.impressions >= 10 && b.position - b.positionBefore >= 3)
    .sort((a, b) => b.position - b.positionBefore! - (a.position - a.positionBefore!))
    .map((b): Highlight => ({ query: b.query, type: "perdeu_posicao", impressions: b.impressions, ctr: b.ctr, position: b.position, positionBefore: b.positionBefore }));
  const r: Highlight[] = [];
  for (let i = 0; r.length < max && (i < fewClicks.length || i < dropped.length); i++) {
    if (fewClicks[i]) r.push(fewClicks[i]);
    if (dropped[i] && r.length < max) r.push(dropped[i]);
  }
  return r;
}

export type ScData = {
  property: string;
  period: { start: string; end: string };
  totals: ScTotals;
  previous: ScTotals;
  weeks: Array<{ start: string; clicks: number; impressions: number }>;
  searches: ScSearch[];
  pages: Array<{ url: string; clicks: number; impressions: number; position: number }>;
  pagesWithImpressions: number;
  highlights: Highlight[];
  focus: SearchFocus[];
};

const PAGES_LIMIT = 1000;
const SEARCH_PAGES_LIMIT = 1000;

const mostClickedFirst = (a: ScRow, b: ScRow) => b.clicks - a.clicks || b.impressions - a.impressions;

export async function readSearchConsole(c: SearchConsoleClient, property: string, today = new Date()): Promise<ScData> {
  const j = scWindows(today);
  const current = { startDate: j.start, endDate: j.end };
  const before = { startDate: j.previousStart, endDate: j.previousEnd };
  const [tot, totalBefore, days, searches, searchesBefore, pages, searchPages] = await Promise.all([
    c.query(property, current),
    c.query(property, before),
    c.query(property, { startDate: j.weeksStart, endDate: j.end, dimensions: ["date"], rowLimit: 200 }),
    c.query(property, { ...current, dimensions: ["query"], rowLimit: 250 }),
    c.query(property, { ...before, dimensions: ["query"], rowLimit: 500 }),
    c.query(property, { ...current, dimensions: ["page"], rowLimit: PAGES_LIMIT }),
    c.query(property, { ...current, dimensions: ["query", "page"], rowLimit: SEARCH_PAGES_LIMIT }),
  ]);
  const merged = mergeSearches([...searches].sort(mostClickedFirst), searchesBefore);
  return {
    property,
    period: { start: j.start, end: j.end },
    totals: totalsOf(tot),
    previous: totalsOf(totalBefore),
    weeks: weeks(days, j.weeksStart),
    searches: merged.slice(0, 15),
    pages: [...pages].sort(mostClickedFirst).slice(0, 15).map((l) => ({ url: l.keys[0], clicks: l.clicks, impressions: l.impressions, position: l.position })),
    pagesWithImpressions: pages.filter((l) => l.impressions > 0).length,
    highlights: highlights(merged),
    focus: searchFocus(merged, mostShownPages(searchPages)),
  };
}
