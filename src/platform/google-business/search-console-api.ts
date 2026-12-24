import { codeOf } from "./local-posts-api";
import { mostShownPages, searchFocus, type SearchFocus } from "./search-focus";

export const SC = "https://www.googleapis.com/webmasters/v3";
export { SEARCH_CONSOLE_SCOPE } from "@/features/connections/oauth-targets";

export type ScErrorCode = "token" | "escopo" | "permissao" | "api_desligada" | "limite" | "recusado" | "nao_encontrado" | "indisponivel";

export class SearchConsoleError extends Error {
  constructor(readonly code: ScErrorCode) {
    super(code);
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type ScProperty = { url: string; permissao: string };
export type ScRow = { keys: string[]; cliques: number; impressions: number; ctr: number; posicao: number };
type ScTotals = { cliques: number; impressions: number; ctr: number; posicao: number };

const TIMEOUT_MS = 20_000;
const DAY = 86_400_000;

export function scCode(status: number, body: unknown): ScErrorCode {
  const t = JSON.stringify(body ?? "");
  if (status === 403 && /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient(Permissions|.*scope)/i.test(t)) return "escopo";
  const c = codeOf(status, body);
  return c === "nada_mudou" || c === "nao_editavel" ? "recusado" : c;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function searchConsoleClient({ token, fetch: f = fetch }: { token: string; fetch?: Fetch }) {
  async function ask(metodo: "GET" | "POST", url: string, body?: unknown): Promise<unknown> {
    let r: Response;
    try {
      r = await f(url, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      throw new SearchConsoleError("indisponivel");
    }
    const j: unknown = await r.json().catch(() => null);
    if (!r.ok) throw new SearchConsoleError(scCode(r.status, j));
    return j;
  }

  return {
    async properties(): Promise<ScProperty[]> {
      const j = (await ask("GET", `${SC}/sites`)) as { siteEntry?: Array<{ siteUrl?: unknown; permissionLevel?: unknown }> } | null;
      return (j?.siteEntry ?? [])
        .filter((s) => typeof s.siteUrl === "string")
        .map((s) => ({ url: s.siteUrl as string, permissao: typeof s.permissionLevel === "string" ? s.permissionLevel : "" }));
    },
    async query(site: string, body: { startDate: string; endDate: string; dimensions?: string[]; rowLimit?: number }): Promise<ScRow[]> {
      const j = (await ask("POST", `${SC}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { dataState: "final", ...body })) as {
        rows?: Array<{ keys?: unknown[]; clicks?: unknown; impressions?: unknown; ctr?: unknown; position?: unknown }>;
      } | null;
      return (j?.rows ?? []).map((r) => ({
        keys: (r.keys ?? []).map(String),
        cliques: num(r.clicks),
        impressions: num(r.impressions),
        ctr: num(r.ctr),
        posicao: num(r.position),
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
  const validItems = props.filter((p) => p.permissao !== "siteUnverifiedUser");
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
  return { inicio: isoDay(start), fim: isoDay(end), previousStart: isoDay(previousStart), previousEnd: isoDay(previousEnd), weeksStart: isoDay(weeksStart) };
}

function totalsOf(rows: ScRow[]): ScTotals {
  const l = rows[0];
  return l ? { cliques: l.cliques, impressions: l.impressions, ctr: l.ctr, posicao: l.posicao } : { cliques: 0, impressions: 0, ctr: 0, posicao: 0 };
}

export function weeks(rows: ScRow[], weeksStart: string): Array<{ inicio: string; cliques: number; impressions: number }> {
  const t0 = Date.parse(`${weeksStart}T00:00:00Z`);
  const r = Array.from({ length: 12 }, (_, k) => ({ inicio: isoDay(new Date(t0 + k * 7 * DAY)), cliques: 0, impressions: 0 }));
  for (const l of rows) {
    const t = Date.parse(`${l.keys[0]}T00:00:00Z`);
    const k = Math.floor((t - t0) / (7 * DAY));
    if (k >= 0 && k < 12) {
      r[k].cliques += l.cliques;
      r[k].impressions += l.impressions;
    }
  }
  return r;
}

export type ScSearch = { busca: string; cliques: number; impressions: number; ctr: number; posicao: number; positionBefore: number | null };
export type Highlight = { busca: string; tipo: "pouco_clique" | "perdeu_posicao"; impressions: number; ctr: number; posicao: number; positionBefore: number | null };

export function mergeSearches(current: ScRow[], previous: ScRow[]): ScSearch[] {
  const before = new Map(previous.map((l) => [l.keys[0], l.posicao]));
  return current.map((l) => ({ busca: l.keys[0], cliques: l.cliques, impressions: l.impressions, ctr: l.ctr, posicao: l.posicao, positionBefore: before.get(l.keys[0]) ?? null }));
}

export function highlights(searches: ScSearch[], max = 6): Highlight[] {
  const little = searches
    .filter((b) => b.impressions >= 50 && b.posicao <= 15 && b.ctr < 0.02)
    .sort((a, b) => b.impressions - a.impressions)
    .map((b): Highlight => ({ busca: b.busca, tipo: "pouco_clique", impressions: b.impressions, ctr: b.ctr, posicao: b.posicao, positionBefore: b.positionBefore }));
  const dropped = searches
    .filter((b) => b.positionBefore !== null && b.impressions >= 10 && b.posicao - b.positionBefore >= 3)
    .sort((a, b) => b.posicao - b.positionBefore! - (a.posicao - a.positionBefore!))
    .map((b): Highlight => ({ busca: b.busca, tipo: "perdeu_posicao", impressions: b.impressions, ctr: b.ctr, posicao: b.posicao, positionBefore: b.positionBefore }));
  const r: Highlight[] = [];
  for (let i = 0; r.length < max && (i < little.length || i < dropped.length); i++) {
    if (little[i]) r.push(little[i]);
    if (dropped[i] && r.length < max) r.push(dropped[i]);
  }
  return r;
}

export type ScData = {
  property: string;
  periodo: { inicio: string; fim: string };
  totals: ScTotals;
  anterior: ScTotals;
  weeks: Array<{ inicio: string; cliques: number; impressions: number }>;
  buscas: ScSearch[];
  paginas: Array<{ pagina: string; cliques: number; impressions: number; posicao: number }>;
  pagesWithImpressions: number;
  highlights: Highlight[];
  focus: SearchFocus[];
};

const PAGES_LIMIT = 1000;
const SEARCH_PAGES_LIMIT = 1000;

const mostClickedFirst = (a: ScRow, b: ScRow) => b.cliques - a.cliques || b.impressions - a.impressions;

export async function readSearchConsole(c: SearchConsoleClient, property: string, today = new Date()): Promise<ScData> {
  const j = scWindows(today);
  const current = { startDate: j.inicio, endDate: j.fim };
  const before = { startDate: j.previousStart, endDate: j.previousEnd };
  const [tot, totalBefore, days, searches, searchesBefore, pages, searchPages] = await Promise.all([
    c.query(property, current),
    c.query(property, before),
    c.query(property, { startDate: j.weeksStart, endDate: j.fim, dimensions: ["date"], rowLimit: 200 }),
    c.query(property, { ...current, dimensions: ["query"], rowLimit: 250 }),
    c.query(property, { ...before, dimensions: ["query"], rowLimit: 500 }),
    c.query(property, { ...current, dimensions: ["page"], rowLimit: PAGES_LIMIT }),
    c.query(property, { ...current, dimensions: ["query", "page"], rowLimit: SEARCH_PAGES_LIMIT }),
  ]);
  const merged = mergeSearches([...searches].sort(mostClickedFirst), searchesBefore);
  return {
    property,
    periodo: { inicio: j.inicio, fim: j.fim },
    totals: totalsOf(tot),
    anterior: totalsOf(totalBefore),
    weeks: weeks(days, j.weeksStart),
    buscas: merged.slice(0, 15),
    paginas: [...pages].sort(mostClickedFirst).slice(0, 15).map((l) => ({ pagina: l.keys[0], cliques: l.cliques, impressions: l.impressions, posicao: l.posicao })),
    pagesWithImpressions: pages.filter((l) => l.impressions > 0).length,
    highlights: highlights(merged),
    focus: searchFocus(merged, mostShownPages(searchPages)),
  };
}
