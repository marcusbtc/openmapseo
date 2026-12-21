import { gridMetrics, roundMetric } from "@/features/grid/metrics";

export const CLIENT_NAME_MIN = 2;
export const CLIENT_NAME_MAX = 80;
export const CLIENT_LOCATIONS_MAX = 200;
export const PANEL_KEYWORDS_MAX = 3;

export type ClientInputError = "name" | "locations";

export function readClientName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= CLIENT_NAME_MIN && name.length <= CLIENT_NAME_MAX ? name : null;
}

export function readProfileIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64);
  return [...new Set(ids)].slice(0, CLIENT_LOCATIONS_MAX);
}

export type PanelGrid = { keyword: string; readAt: Date; depth: number; arp: number | null; atrp: number; solv: number };

export type GridRowInput = { profileId: string; keyword: string; readAt: Date; ranks: Array<{ rank: number | null }>; depth: number };

export function latestGrids(rows: readonly GridRowInput[], perProfile = PANEL_KEYWORDS_MAX): Map<string, PanelGrid[]> {
  const sorted = [...rows].sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
  const result = new Map<string, PanelGrid[]>();
  for (const row of sorted) {
    const list = result.get(row.profileId) ?? [];
    const keyword = row.keyword.toLowerCase();
    if (list.length >= perProfile || list.some((g) => g.keyword.toLowerCase() === keyword)) continue;
    const m = gridMetrics(row.ranks, row.depth);
    list.push({ keyword: row.keyword, readAt: row.readAt, depth: m.depth, arp: roundMetric(m.arp), atrp: roundMetric(m.atrp), solv: m.solv });
    result.set(row.profileId, list);
  }
  return result;
}

export type PanelLocation = {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  health: number | null;
  rating: number | null;
  reviews: number | null;
  grids: PanelGrid[];
  report: { token: string; period: string } | null;
  ai?: { saiv: number; prompt: string; readAt: Date; top: { name: string; percent: number } | null } | null;
};

export type PanelSummary = { locations: number; averageHealth: number | null; averageRating: number | null; reviews: number; averageSolv: number | null };

export function panelSummary(locations: readonly PanelLocation[]): PanelSummary {
  const health = locations.flatMap((l) => (l.health === null ? [] : [l.health]));
  const rated = locations.filter((l) => l.rating !== null);
  const weights = rated.map((l) => Math.max(1, l.reviews ?? 0));
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const solv = locations.flatMap((l) => l.grids.map((g) => g.solv));
  return {
    locations: locations.length,
    averageHealth: health.length ? Math.round(health.reduce((s, v) => s + v, 0) / health.length) : null,
    averageRating: rated.length ? Math.round((rated.reduce((s, l, i) => s + (l.rating ?? 0) * weights[i], 0) / weightSum) * 10) / 10 : null,
    reviews: locations.reduce((s, l) => s + (l.reviews ?? 0), 0),
    averageSolv: solv.length ? Math.round(solv.reduce((s, v) => s + v, 0) / solv.length) : null,
  };
}
