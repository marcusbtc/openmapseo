import { codeOf, type GoogleErrorCode } from "./local-posts-api";

export const PERF = "https://businessprofileperformance.googleapis.com/v1";

export const METRICAS = [
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "WEBSITE_CLICKS",
  "MESSAGING_CLICKS",
  "BUSINESS_BOOKINGS",
] as const;
export type Metrica = (typeof METRICAS)[number];

export const PERIODS = [30, 90, 180, 365, 545] as const;
export type InsightsPeriod = (typeof PERIODS)[number];

export function readInsightsPeriod(v: unknown): InsightsPeriod {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? (n as InsightsPeriod) : 30;
}

export class PerformanceError extends Error {
  constructor(readonly code: GoogleErrorCode) {
    super(code);
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type Serie = Record<Metrica, Map<string, number>>;
export type Term = { termo: string; valor: number | null; below: number | null };

const TIMEOUT_MS = 15_000;
export const TERMS_PER_PAGE = 100;
export const MAX_TERM_PAGES = 50;
const DAY = 86_400_000;

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const sumDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

export const REPORT_DELAY_DAYS = 7;

export const dayPlus = (day: string, n: number) => isoDay(sumDays(new Date(`${day}T00:00:00Z`), n));

export function lastReportedDay(s: Serie, yesterday: string): string {
  for (let back = 0; back <= REPORT_DELAY_DAYS; back++) {
    const day = dayPlus(yesterday, -back);
    if (METRICAS.some((m) => (s[m].get(day) ?? 0) > 0)) return day;
  }
  return yesterday;
}

export function windows(today: Date, days: InsightsPeriod) {
  return windowsEnding(dayPlus(isoDay(today), -1), days);
}

export function reportedWindows(s: Serie, today: Date, days: InsightsPeriod) {
  return windowsEnding(lastReportedDay(s, dayPlus(isoDay(today), -1)), days);
}

function windowsEnding(lastDay: string, days: InsightsPeriod) {
  const end = new Date(`${lastDay}T00:00:00Z`);
  const start = sumDays(end, -(days - 1));
  const previousEnd = sumDays(start, -1);
  const previousStart = sumDays(previousEnd, -(days - 1));
  return { inicio: isoDay(start), fim: isoDay(end), previousStart: isoDay(previousStart), previousEnd: isoDay(previousEnd) };
}

const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const integer = (v: unknown): number | null => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export function performanceClient({ token, local, fetch: f = fetch }: { token: string; local: string; fetch?: Fetch }) {
  const m = local.match(/^accounts\/[\w-]+\/(locations\/[\w-]+)$/);
  if (!m) throw new PerformanceError("nao_encontrado");
  const loc = m[1];

  async function get(url: string): Promise<unknown> {
    let r: Response;
    try {
      r = await f(url, { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    } catch {
      throw new PerformanceError("indisponivel");
    }
    const text = await r.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!r.ok) throw new PerformanceError(codeOf(r.status, json));
    return json;
  }

  return {
    async daily(start: string, end: string): Promise<Serie> {
      const [ai, mi, di] = parts(start);
      const [af, mf, df] = parts(end);
      const q = new URLSearchParams();
      for (const x of METRICAS) q.append("dailyMetrics", x);
      q.set("dailyRange.start_date.year", String(ai));
      q.set("dailyRange.start_date.month", String(mi));
      q.set("dailyRange.start_date.day", String(di));
      q.set("dailyRange.end_date.year", String(af));
      q.set("dailyRange.end_date.month", String(mf));
      q.set("dailyRange.end_date.day", String(df));
      const j = (await get(`${PERF}/${loc}:fetchMultiDailyMetricsTimeSeries?${q}`)) as { multiDailyMetricTimeSeries?: Array<{ dailyMetricTimeSeries?: unknown[] }> } | null;
      const serie = Object.fromEntries(METRICAS.map((x) => [x, new Map<string, number>()])) as Serie;
      for (const block of j?.multiDailyMetricTimeSeries ?? []) {
        for (const s of (block.dailyMetricTimeSeries ?? []) as Array<{ dailyMetric?: string; timeSeries?: { datedValues?: Array<{ date?: { year?: number; month?: number; day?: number }; value?: unknown }> } }>) {
          const target = serie[s.dailyMetric as Metrica];
          if (!target) continue;
          for (const dv of s.timeSeries?.datedValues ?? []) {
            const d = dv.date;
            if (!d?.year || !d.month || !d.day) continue;
            const key = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
            target.set(key, (target.get(key) ?? 0) + (integer(dv.value) ?? 0));
          }
        }
      }
      return serie;
    },
    async termos(start: string, end: string): Promise<Term[]> {
      const [ai, mi] = parts(start);
      const [af, mf] = parts(end);
      type Page = { searchKeywordsCounts?: Array<{ searchKeyword?: unknown; insightsValue?: { value?: unknown; threshold?: unknown } }>; nextPageToken?: unknown } | null;
      const rawItems: NonNullable<NonNullable<Page>["searchKeywordsCounts"]> = [];
      const seenItems = new Set<string>();
      let token: string | null = null;
      for (let page = 0; page < MAX_TERM_PAGES; page++) {
        const q = new URLSearchParams({
          "monthlyRange.start_month.year": String(ai),
          "monthlyRange.start_month.month": String(mi),
          "monthlyRange.end_month.year": String(af),
          "monthlyRange.end_month.month": String(mf),
          pageSize: String(TERMS_PER_PAGE),
        });
        if (token) q.set("pageToken", token);
        const j = (await get(`${PERF}/${loc}/searchkeywords/impressions/monthly?${q}`)) as Page;
        rawItems.push(...(j?.searchKeywordsCounts ?? []));
        const prox = typeof j?.nextPageToken === "string" && j.nextPageToken ? j.nextPageToken : null;
        if (!prox || seenItems.has(prox)) break;
        seenItems.add(prox);
        token = prox;
      }
      return rawItems
        .map((k) => ({ termo: typeof k.searchKeyword === "string" ? k.searchKeyword.trim().slice(0, 120) : "", valor: integer(k.insightsValue?.value), below: integer(k.insightsValue?.threshold) }))
        .filter((k) => k.termo && (k.valor !== null || k.below !== null))
        .sort((a, b) => (b.valor ?? b.below ?? 0) - (a.valor ?? a.below ?? 0));
    },
  };
}

export type PerformanceClient = ReturnType<typeof performanceClient>;

export type Totals = {
  vistas: number;
  buscaCelular: number;
  buscaComputador: number;
  mapsCelular: number;
  mapsComputador: number;
  busca: number;
  maps: number;
  celular: number;
  computador: number;
  ligacoes: number;
  rotas: number;
  site: number;
  mensagens: number;
  reservas: number;
  acoes: number;
};

export const ORIGINS = ["buscaCelular", "buscaComputador", "mapsCelular", "mapsComputador"] as const;
export type Origin = (typeof ORIGINS)[number];
const SOURCE_METRIC: Record<Origin, Metrica> = {
  buscaCelular: "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  buscaComputador: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  mapsCelular: "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  mapsComputador: "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
};

export type Insights = {
  dias: InsightsPeriod;
  inicio: string;
  fim: string;
  atual: Totals;
  anterior: Totals;
  serie: Array<{ inicio: string; vistas: number; acoes: number; origins: Record<Origin, number> }>;
  termos: Term[];
  termMonths: { de: string; ate: string };
  vazio: boolean;
};

export function totals(s: Serie, de: string, ate: string): Totals {
  const soma = (x: Metrica) => {
    let t = 0;
    for (const [d, v] of s[x]) if (d >= de && d <= ate) t += v;
    return t;
  };
  const ms = soma("BUSINESS_IMPRESSIONS_MOBILE_SEARCH");
  const ds = soma("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH");
  const mm = soma("BUSINESS_IMPRESSIONS_MOBILE_MAPS");
  const dm = soma("BUSINESS_IMPRESSIONS_DESKTOP_MAPS");
  const links = soma("CALL_CLICKS");
  const routes = soma("BUSINESS_DIRECTION_REQUESTS");
  const site = soma("WEBSITE_CLICKS");
  const messages = soma("MESSAGING_CLICKS");
  const reservations = soma("BUSINESS_BOOKINGS");
  return { vistas: ms + ds + mm + dm, buscaCelular: ms, buscaComputador: ds, mapsCelular: mm, mapsComputador: dm, busca: ms + ds, maps: mm + dm, celular: ms + mm, computador: ds + dm, ligacoes: links, rotas: routes, site, mensagens: messages, reservas: reservations, acoes: links + routes + site + messages + reservations };
}

const ACTIONS: Metrica[] = ["CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "WEBSITE_CLICKS", "MESSAGING_CLICKS", "BUSINESS_BOOKINGS"];

export function buildInsights(s: Serie, terms: Term[], days: InsightsPeriod, today: Date): Insights {
  const j = reportedWindows(s, today, days);
  const asked = windows(today, days);
  const current = totals(s, j.inicio, j.fim);
  const previous = totals(s, j.previousStart, j.previousEnd);
  const step = days === 30 ? 1 : days <= 180 ? 7 : 14;
  const serie: Insights["serie"] = [];
  for (let bar = Math.floor(days / step); bar >= 1; bar--) {
    const de = dayPlus(j.fim, 1 - bar * step);
    const ate = dayPlus(de, step - 1);
    let actions = 0;
    const origins = Object.fromEntries(ORIGINS.map((o) => [o, 0])) as Record<Origin, number>;
    for (const o of ORIGINS) for (const [k, v] of s[SOURCE_METRIC[o]]) if (k >= de && k <= ate) origins[o] += v;
    for (const x of ACTIONS) for (const [k, v] of s[x]) if (k >= de && k <= ate) actions += v;
    const views = ORIGINS.reduce((t, o) => t + origins[o], 0);
    serie.push({ inicio: de, vistas: views, acoes: actions, origins });
  }
  return {
    dias: days,
    inicio: j.inicio,
    fim: j.fim,
    atual: current,
    anterior: previous,
    serie,
    termos: terms,
    termMonths: { de: asked.inicio.slice(0, 7), ate: asked.fim.slice(0, 7) },
    vazio: current.vistas === 0 && current.acoes === 0 && previous.vistas === 0 && previous.acoes === 0 && terms.length === 0,
  };
}

export function partes100(values: number[]): number[] {
  const total = values.reduce((t, v) => t + v, 0);
  if (!total) return values.map(() => 0);
  const rawItems = values.map((v) => (v / total) * 100);
  const base = rawItems.map(Math.floor);
  let missing = 100 - base.reduce((t, v) => t + v, 0);
  const order = rawItems.map((v, ix) => [v - Math.floor(v), ix] as const).sort((x, y) => y[0] - x[0]);
  for (const [, ix] of order) {
    if (missing <= 0) break;
    base[ix] += 1;
    missing -= 1;
  }
  return base;
}

export function variation(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function readInsights(c: PerformanceClient, days: InsightsPeriod, today = new Date()): Promise<Insights> {
  const j = windows(today, days);
  const [s, terms] = await Promise.all([c.daily(dayPlus(j.previousStart, -REPORT_DELAY_DAYS), j.fim), c.termos(j.inicio, j.fim)]);
  return buildInsights(s, terms, days, today);
}
