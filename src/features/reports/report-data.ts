import type { ReviewsResult, PostsResult } from "@/features/engines/analyses";
import type { ItemState, IdItem } from "@/features/health/health";
import type { Center, SpacingMeters } from "@/features/grid/lattice";
import type { GridLevel } from "@/features/grid/model";

import { isPeriod } from "./monthly/report-period";

export type ReportPin = [row: number, column: number, rank: number | null];
export type ReportArea = { center: Center | null; business: Center | null; spacing: SpacingMeters; pins: ReportPin[] };
export type EarlierReading = { inTop3: number; total: number; readAt: string; pins?: ReportPin[] };
export type ContactMonth = { month: string; contacts: number };

export type ReportData = {
  version: 1;
  period: string;
  generatedAt: string;
  partial: boolean;
  client: { name: string; city: string | null; category: string | null; site: string | null };
  health: {
    score: number;
    previous: number | null;
    gaps: number;
    partials: number;
    readingsInMonth: number;
    readAt: string;
  } | null;
  reviews: {
    rating: number | null;
    total: number | null;
    thisMonth: { n: number; average: number } | null;
    answeredPct: number | null;
    responseDays: number | null;
    readAt: string | null;
  } | null;
  posts: {
    thisMonth: number;
    daysWithoutPost: number | null;
    averageGapDays: number | null;
    latest: Array<{ date: string; text: string }>;
    readAt: string;
  } | null;
  grid?: {
    keywords: Array<{
      keyword: string;
      size: number;
      level?: GridLevel;
      average: number;
      inTop3: number;
      total: number;
      previous: number | null;
      readAt: string;
      area?: ReportArea;
      before?: EarlierReading;
    }>;
  } | null;
  insights?: {
    from: string;
    to: string;
    views: number;
    search: number;
    maps: number;
    calls: number;
    routes: number;
    site: number;
    actions: number;
    previous: { views: number; actions: number } | null;
    terms: string[];
    months?: ContactMonth[];
  } | null;
  aiOverview?: {
    checked: number;
    answered: number;
    cited: number;
    siteIsSource: number;
    engines: string[];
    citedQueries: string[];
    previous: { checked: number; cited: number } | null;
    checkedAt: string;
  } | null;
  plan?: PlanStep[];
  rankTracking?: RankTracking;
  aiVisibility?: AiVisibilityReport;
  nextSteps?: NextSteps | null;
};

export type AiGridReportInput = { readAt: Date; prompt: string; saiv: number; competitors: ReadonlyArray<{ name: string; percent: number; answers: number; you: boolean }> };
export type AiVisibilityReport = {
  latest: { prompt: string; saiv: number; readAt: string; competitors: Array<{ name: string; percent: number; you: boolean }> };
  trend: Array<{ readAt: string; saiv: number }>;
};

export type NextSteps = { builtAt: string; actions: Array<{ title: string; detail: string }> };

export type RankRun = { readAt: string; arp: number | null; atrp: number; solv: number; depth: number; total: number; best: number | null; worst: number | null; missing: number };
export type RankKeyword = { keyword: string; latest: RankRun | null; previous: RankRun | null };
export type RankTracking = { keywords: RankKeyword[] };
export type CampaignRunInput = { keyword: string; readAt: Date; ranks: ReadonlyArray<number | null>; depth: number };

export type PlanStep = { key: string; values?: Record<string, string | number> };

export type GridReadingInput = { keyword: string; size: number; shape?: string; level?: string | null; nearAverage: number; inTop3: number; total: number; readAt: Date; area?: ReportArea };
export type AiCheckInput = { round: string; query: string; engine: string; hasAnswer: boolean; cited: boolean; sourceSite: boolean; doneAt: Date };
export type HealthItemInput = { id: IdItem; estado: ItemState; pointsLost: number };

type HealthReadingInput = { readAt: Date; score: number; missing: number; partial: number };
export type EngineReading<T> = { criadaEm: Date; result: T };

export type ReportInput = {
  periodo: string;
  agora: Date;
  perfil: {
    name: string;
    city: string | null;
    category: string | null;
    site: string | null;
    ratingHundredths: number | null;
    reviewCount: number | null;
  };
  readings: HealthReadingInput[];
  avaliacoes: EngineReading<ReviewsResult> | null;
  postagens: EngineReading<PostsResult> | null;
  grades?: GridReadingInput[];
  aiChecks?: AiCheckInput[];
  healthItems?: HealthItemInput[];
  insights?: ReportData["insights"];
  campaigns?: { keywords: readonly string[]; runs: readonly CampaignRunInput[] };
  aiGrids?: readonly AiGridReportInput[];
  nextSteps?: NextSteps | null;
};

export function readData(json: string): ReportData | null {
  try {
    const d = JSON.parse(json) as ReportData;
    return d && d.version === 1 && isPeriod(d.period) && typeof d.client?.name === "string" ? d : null;
  } catch {
    return null;
  }
}
