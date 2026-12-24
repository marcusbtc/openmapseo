import type { ScData } from "@/platform/google-business/search-console-api";

export type Metric = "clicks" | "impressions";
export type Week = { start: string; value: number };
export type Period = { name: "older" | "before" | "now"; weeks: Week[]; start: string; end: string; total: number };

const WEEKS_PER_PERIOD = 4;
const DAY = 86_400_000;
const PERIODS = ["older", "before", "now"] as const;
const SAME_PERCENT = 1;
const DOMAIN_PROPERTY = "sc-domain:";

const lastDayOf = (week: Week) => new Date(Date.parse(`${week.start}T00:00:00Z`) + 6 * DAY).toISOString().slice(0, 10);

export function hasNumbers(data: ScData): boolean {
  return data.totals.impressions > 0 || data.weeks.some((week) => week.impressions > 0);
}

export function metricOf(data: ScData): Metric {
  return data.totals.cliques > 0 || data.weeks.some((week) => week.cliques > 0) ? "clicks" : "impressions";
}

export function periodsOf(weeks: ScData["weeks"], metric: Metric): Period[] {
  const values = weeks.map((week): Week => ({ start: week.inicio, value: metric === "clicks" ? week.cliques : week.impressions }));
  return PERIODS.map((name, index) => {
    const own = values.slice(index * WEEKS_PER_PERIOD, (index + 1) * WEEKS_PER_PERIOD);
    return { name, weeks: own, start: own[0]!.start, end: lastDayOf(own[own.length - 1]!), total: own.reduce((sum, week) => sum + week.value, 0) };
  });
}

export function percentChange(now: number, before: number): number | null {
  if (!before) return null;
  const percent = Math.round(((now - before) / before) * 100);
  return Math.abs(percent) < SAME_PERCENT ? 0 : percent;
}

export function placesGained(position: number, before: number | null): number {
  return before === null ? 0 : Math.round((before - position) * 10) / 10;
}

function readablePath(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

export const propertyName = (property: string) => (property.startsWith(DOMAIN_PROPERTY) ? property.slice(DOMAIN_PROPERTY.length) : property);

const hostOf = (url: URL) => url.hostname.replace(/^www\./, "");

function hostOfProperty(property: string): string | null {
  if (property.startsWith(DOMAIN_PROPERTY)) return property.slice(DOMAIN_PROPERTY.length);
  return URL.canParse(property) ? hostOf(new URL(property)) : null;
}

export function pageName(address: string, property: string): string | null {
  if (!URL.canParse(address)) return address;
  const url = new URL(address);
  const path = `${readablePath(url.pathname)}${url.search}`;
  if (hostOf(url) !== hostOfProperty(property)) return path === "/" ? hostOf(url) : `${hostOf(url)}${path}`;
  return path === "/" ? null : path;
}

export function searchConsoleLink(property: string): string {
  return `https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(property)}`;
}
