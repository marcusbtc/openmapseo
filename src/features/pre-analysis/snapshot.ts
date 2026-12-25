import type { Readings } from "./types";

export type PreAnalysisData = {
  version: 1;
  listing: Readings["listing"];
  reading?: Omit<Readings, "listing">;
  answeredPct: number | null;
  competitors: Array<{ name: string; rank: number; rating: number | null }>;
};

export function snapshotFromPreAnalysis(readings: Readings): PreAnalysisData {
  const reviews = readings.avaliacoes ?? [];
  const { listing, ...reading } = readings;
  return {
    version: 1,
    listing: listing,
    reading,
    answeredPct: reviews.length ? Math.round((reviews.filter((r) => r.respondida).length / reviews.length) * 100) : null,
    competitors: (readings.concorrentes ?? []).slice(0, 10).map((c) => ({ name: c.nome, rank: c.posicao, rating: c.nota })),
  };
}

export function readSnapshot(json: string): PreAnalysisData | null {
  try {
    const value = JSON.parse(json) as PreAnalysisData;
    return value && value.version === 1 && typeof value.listing?.nome === "string" ? value : null;
  } catch {
    return null;
  }
}
