import { METRICAS, REPORT_DELAY_DAYS, isoDay, type Metrica, type Serie, type Term } from "@/platform/google-business/performance-api";

export const GOOGLE_DAYS = 540;
export const TREND_MONTHS = 3;
export const TRENDS_SHOWN = 10;

const DAY = 86_400_000;

export const DAY_FIELDS = ["searchMobile", "searchDesktop", "mapsMobile", "mapsDesktop", "calls", "directions", "website", "messages", "bookings"] as const;
export type DayField = (typeof DAY_FIELDS)[number];
export type DayRow = { day: string } & Record<DayField, number>;

const FIELD_METRIC: Record<DayField, Metrica> = {
  searchMobile: "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  searchDesktop: "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  mapsMobile: "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  mapsDesktop: "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  calls: "CALL_CLICKS",
  directions: "BUSINESS_DIRECTION_REQUESTS",
  website: "WEBSITE_CLICKS",
  messages: "MESSAGING_CLICKS",
  bookings: "BUSINESS_BOOKINGS",
};

export function emptySerie(): Serie {
  return Object.fromEntries(METRICAS.map((m) => [m, new Map<string, number>()])) as Serie;
}

export function daysFromSerie(s: Serie, lastDay: string): DayRow[] {
  const days = new Set<string>();
  for (const m of METRICAS) for (const day of s[m].keys()) if (day <= lastDay) days.add(day);
  return [...days].sort().map((day) => {
    const row = { day } as DayRow;
    for (const field of DAY_FIELDS) row[field] = s[FIELD_METRIC[field]].get(day) ?? 0;
    return row;
  });
}

export function serieFromDays(rows: readonly DayRow[]): Serie {
  const s = emptySerie();
  for (const row of rows) for (const field of DAY_FIELDS) s[FIELD_METRIC[field]].set(row.day, row[field]);
  return s;
}

export function mergeSerie(stored: Serie, live: Serie): Serie {
  const s = emptySerie();
  for (const m of METRICAS) {
    for (const [day, v] of stored[m]) s[m].set(day, v);
    for (const [day, v] of live[m]) s[m].set(day, v);
  }
  return s;
}

export function googleFloor(today: Date): string {
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return isoDay(new Date(base - GOOGLE_DAYS * DAY));
}

export type Coverage = { since: string | null; from: string; complete: boolean; previousComplete: boolean };

export function coverage(since: string | null, floor: string, window: { inicio: string; previousStart: string }): Coverage {
  const from = since !== null && since < floor ? since : floor;
  return { since, from, complete: from <= window.inicio, previousComplete: from <= window.previousStart };
}

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

export function completeMonths(today: Date, count: number): string[] {
  const months: string[] = [];
  for (let back = count; back >= 1; back--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
    months.push(monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1));
  }
  return months;
}

export function settledMonths(today: Date, count: number): string[] {
  return completeMonths(new Date(today.getTime() - REPORT_DELAY_DAYS * DAY), count);
}

export function termsSettledOn(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return isoDay(new Date(Date.UTC(year, m, 1 + REPORT_DELAY_DAYS)));
}

export function monthsBetween(from: string, to: string): string[] {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  const months: string[] = [];
  for (let y = fy, m = fm; y < ty || (y === ty && m <= tm); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) months.push(monthKey(y, m));
  return months;
}

export type TermMonthRow = { month: string; term: string; impressions: number | null; below: number | null };
export function termTotals(rows: readonly TermMonthRow[]): Term[] {
  const totals = new Map<string, Term>();
  for (const row of rows) {
    const key = row.term.toLowerCase();
    const total = totals.get(key) ?? { termo: row.term, valor: null, below: null };
    if (row.impressions !== null) total.valor = (total.valor ?? 0) + row.impressions;
    else if (row.below !== null) total.below = (total.below ?? 0) + row.below;
    totals.set(key, total);
  }
  return [...totals.values()]
    .map((total) => (total.valor === null ? total : { ...total, below: null }))
    .sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1) || (b.below ?? 0) - (a.below ?? 0) || a.termo.localeCompare(b.termo));
}

export type TermTrend = { term: string; recent: number; before: number; change: number; percent: number | null };
export type Trends = { recent: { from: string; to: string }; before: { from: string; to: string }; ready: boolean; missing: number; rising: TermTrend[]; falling: TermTrend[] };

export function trendingTerms(rows: readonly TermMonthRow[], fetched: readonly string[], today: Date, shown = TRENDS_SHOWN): Trends {
  const months = settledMonths(today, TREND_MONTHS * 2);
  const beforeMonths = months.slice(0, TREND_MONTHS);
  const recentMonths = months.slice(TREND_MONTHS);
  const have = new Set(fetched);
  const missing = months.filter((m) => !have.has(m)).length;
  const base = { recent: { from: recentMonths[0]!, to: recentMonths.at(-1)! }, before: { from: beforeMonths[0]!, to: beforeMonths.at(-1)! }, ready: missing === 0, missing };
  if (missing) return { ...base, rising: [], falling: [] };
  const totals = new Map<string, { term: string; recent: number; before: number }>();
  for (const row of rows) {
    const side = recentMonths.includes(row.month) ? "recent" : beforeMonths.includes(row.month) ? "before" : null;
    if (!side) continue;
    const key = row.term.toLowerCase();
    const entry = totals.get(key) ?? { term: row.term, recent: 0, before: 0 };
    entry[side] += row.impressions ?? 0;
    totals.set(key, entry);
  }
  const trends = [...totals.values()].map((e): TermTrend => ({ ...e, change: e.recent - e.before, percent: e.before > 0 ? Math.round(((e.recent - e.before) / e.before) * 1000) / 10 : null }));
  const byTerm = (a: TermTrend, b: TermTrend) => a.term.localeCompare(b.term);
  return {
    ...base,
    rising: trends.filter((e) => e.change > 0).sort((a, b) => b.change - a.change || byTerm(a, b)).slice(0, shown),
    falling: trends.filter((e) => e.change < 0).sort((a, b) => a.change - b.change || byTerm(a, b)).slice(0, shown),
  };
}
