export const CLIENT_NAME_MIN = 2;
export const CLIENT_NAME_MAX = 80;
export const CLIENT_LOCATIONS_MAX = 200;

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

export type LocationScore = { health: number | null; rating: number | null; reviews: number | null };

export type PanelLocation = LocationScore & {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  map: { keyword: string; percent: number; readAt: Date } | null;
};

export type ScoreSummary = { health: number | null; rating: number | null; reviews: number };

export function summaryOf(locations: readonly LocationScore[]): ScoreSummary {
  const health = locations.flatMap((location) => (location.health === null ? [] : [location.health]));
  const rated = locations.flatMap(({ rating, reviews }) => (rating === null ? [] : [{ rating, weight: Math.max(1, reviews ?? 0) }]));
  const weight = rated.reduce((sum, one) => sum + one.weight, 0);
  return {
    health: health.length ? Math.round(health.reduce((sum, score) => sum + score, 0) / health.length) : null,
    rating: rated.length ? Math.round((rated.reduce((sum, one) => sum + one.rating * one.weight, 0) / weight) * 10) / 10 : null,
    reviews: locations.reduce((sum, location) => sum + (location.reviews ?? 0), 0),
  };
}

export function openLocation(locations: readonly PanelLocation[], wanted: unknown): PanelLocation | null {
  const chosen = locations.find((location) => location.id === wanted);
  if (chosen) return chosen;
  const read = locations.filter((location) => location.map !== null).sort((a, b) => b.map!.readAt.getTime() - a.map!.readAt.getTime());
  return read[0] ?? locations[0] ?? null;
}
