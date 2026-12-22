import { z } from "zod";

import type { Coverage, TermTrend, Trends } from "@/features/insights/history";
import type { InsightsWithHistory } from "@/features/insights/history-store";
import type { Totals } from "@/platform/google-business/performance-api";

export const history = z
  .object({
    storedSince: z.string().nullable().describe("First day stored for this business, YYYY-MM-DD. null before the first read."),
    dataFrom: z.string().describe("First day with data: the earlier of storedSince and the oldest day Google still keeps (about 18 months back)."),
    complete: z.boolean().describe("false when the period starts before dataFrom, so its first days count as zero."),
    previousComplete: z.boolean().describe("false when the period before starts before dataFrom; its comparison is then not like for like."),
  })
  .describe("Where the stored history starts.");

const trend = z.object({
  term: z.string(),
  recent: z.number().describe("Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0."),
  before: z.number().describe("Impressions over the 3 months before."),
  change: z.number(),
  percent: z.number().nullable().describe("Change in percent. null when before is 0."),
});

export const searchTermTrends = z
  .object({
    recent: z.object({ from: z.string(), to: z.string() }).describe("Months compared, YYYY-MM."),
    before: z.object({ from: z.string(), to: z.string() }),
    ready: z.boolean().describe("false until all 6 months are stored; the lists are empty until then."),
    missingMonths: z.number(),
    rising: z.array(trend).describe("Up to 10 terms with the largest gain."),
    falling: z.array(trend).describe("Up to 10 terms with the largest loss."),
  })
  .describe("Rising and falling search terms: the last 3 full months against the 3 before.");

export function historyView(c: Coverage) {
  return { storedSince: c.since, dataFrom: c.from, complete: c.complete, previousComplete: c.previousComplete };
}

const trendView = (t: TermTrend) => ({ term: t.term, recent: t.recent, before: t.before, change: t.change, percent: t.percent });

export function trendsView(t: Trends) {
  return { recent: t.recent, before: t.before, ready: t.ready, missingMonths: t.missing, rising: t.rising.map(trendView), falling: t.falling.map(trendView) };
}

export const insightsTotals = z.object({
  views: z.number(),
  searchMobile: z.number(),
  searchDesktop: z.number(),
  mapsMobile: z.number(),
  mapsDesktop: z.number(),
  search: z.number(),
  maps: z.number(),
  mobile: z.number(),
  desktop: z.number(),
  calls: z.number(),
  directions: z.number(),
  websiteClicks: z.number(),
  messages: z.number(),
  bookings: z.number(),
  actions: z.number().describe("Calls, directions, website clicks, messages and bookings together."),
});

export function totalsView(t: Totals) {
  return {
    views: t.vistas,
    searchMobile: t.buscaCelular,
    searchDesktop: t.buscaComputador,
    mapsMobile: t.mapsCelular,
    mapsDesktop: t.mapsComputador,
    search: t.busca,
    maps: t.maps,
    mobile: t.celular,
    desktop: t.computador,
    calls: t.ligacoes,
    directions: t.rotas,
    websiteClicks: t.site,
    messages: t.mensagens,
    bookings: t.reservas,
    actions: t.acoes,
  };
}

export function insightsView(i: InsightsWithHistory) {
  return {
    days: i.dias,
    from: i.inicio,
    to: i.fim,
    current: totalsView(i.atual),
    previous: totalsView(i.anterior),
    series: i.serie.map((s) => ({ from: s.inicio, views: s.vistas, actions: s.acoes, searchMobile: s.origins.buscaCelular, searchDesktop: s.origins.buscaComputador, mapsMobile: s.origins.mapsCelular, mapsDesktop: s.origins.mapsComputador })),
    searchTerms: i.termos.map((t) => ({ term: t.termo, impressions: t.valor, below: t.below })),
    searchTermMonths: { from: i.termMonths.de, to: i.termMonths.ate },
    empty: i.vazio,
    history: historyView(i.history),
    searchTermTrends: trendsView(i.trends),
  };
}
