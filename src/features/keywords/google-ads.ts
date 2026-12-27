import { z } from "zod";

import type { AdCompetition, TrendDirection, Series12, YearTrend, MonthlyVolume } from "./types";

const monthSchema = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  search_volume: z.number().nullable(),
});

const itemSchema = z.object({
  keyword: z.string().trim().min(1),
  search_volume: z.number().nullable().optional(),
  competition: z.string().nullable().optional(),
  cpc: z.number().nullable().optional(),
  monthly_searches: z.array(monthSchema).nullable().optional(),
});

export type GoogleAdsMetric = {
  readonly keyword: string;
  readonly volume: MonthlyVolume;
  readonly competition: AdCompetition;
  readonly trend: YearTrend;
  readonly cpc: number | null;
};

const COMPETITION: Record<string, AdCompetition> = {
  LOW: "baixa",
  MEDIUM: "media",
  HIGH: "alta",
};

function volumeOf(value: number | null | undefined): MonthlyVolume {
  if (value == null || !Number.isInteger(value) || value <= 0) return { tipo: "pouca_busca" };
  return { tipo: "numero", valor: value };
}

function competitionOf(value: string | null | undefined): AdCompetition {
  if (!value) return "sem_dado";
  return COMPETITION[value] ?? "sem_dado";
}

function isSeries12(values: readonly number[]): values is Series12 {
  return values.length === 12;
}

const average3 = (a: number, b: number, c: number) => (a + b + c) / 3;

export function measureTrend(months: Series12): { heading: TrendDirection; variationPct: number | null } {
  const start = average3(months[0], months[1], months[2]);
  const end = average3(months[9], months[10], months[11]);
  if (start === 0) return { heading: end > 0 ? "sobe" : "estavel", variationPct: null };
  const variationPct = Math.round(((end - start) / start) * 100);
  const ratio = end / start;
  return { heading: ratio > 1.1 ? "sobe" : ratio < 0.9 ? "cai" : "estavel", variationPct };
}

function trendOf(months: z.infer<typeof monthSchema>[] | null | undefined): YearTrend {
  if (!months) return { type: "sem_tendencia" };
  const sorted = [...months].sort((a, b) => a.year - b.year || a.month - b.month);
  const values: number[] = [];
  for (const month of sorted) {
    if (month.search_volume == null || !Number.isFinite(month.search_volume)) return { type: "sem_tendencia" };
    values.push(month.search_volume);
  }
  if (!isSeries12(values) || values.every((value) => value === 0)) return { type: "sem_tendencia" };
  const peak = values.indexOf(Math.max(...values));
  return { type: "serie", months: values, ...measureTrend(values), peakMonth: sorted[peak]?.month ?? 1 };
}

export function readGoogleAdsResult(raw: unknown): readonly GoogleAdsMetric[] {
  const list = z.array(itemSchema).safeParse(raw);
  if (!list.success) return [];
  return list.data.map((item) => ({
    keyword: item.keyword,
    volume: volumeOf(item.search_volume),
    competition: competitionOf(item.competition),
    trend: trendOf(item.monthly_searches),
    cpc: item.cpc != null && Number.isFinite(item.cpc) && item.cpc >= 0 ? Math.round(item.cpc * 100) / 100 : null,
  }));
}
