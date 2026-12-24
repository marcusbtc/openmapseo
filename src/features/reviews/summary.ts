import type { ThemeShare } from "@/features/sentiment/themes";
import { isoInZone } from "@/platform/i18n/dates";

import type { Review, Stars } from "./machine";

export const MONTHS_SHOWN = 12;
export const LOW_STARS = 3;
const THEMES_PER_SIDE = 3;
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const RATINGS: readonly Stars[] = [5, 4, 3, 2, 1];

export type ReviewStatus = "waiting" | "draft" | "approved" | "answered";
export type MonthCount = { month: string; good: number; low: number };
export type RatingCount = { stars: Stars; count: number; percent: number };

export type ReviewsSummary = {
  total: number;
  average: number | null;
  ratings: RatingCount[];
  answered: number;
  answeredPercent: number;
  waiting: number;
  waitingLow: number;
  drafts: number;
  approved: number;
  created: number;
  changed: number;
  last30Days: number;
  previous30Days: number;
  months: MonthCount[];
};

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function reviewStatus(review: Pick<Review, "fase" | "respostaGoogle">): ReviewStatus {
  if (review.fase.tipo === "aguardando") return "draft";
  if (review.fase.tipo === "aprovada") return "approved";
  return review.respostaGoogle ? "answered" : "waiting";
}

function monthsUntil(last: string): string[] {
  const [year = 0, month = 1] = last.split("-").map(Number);
  return Array.from({ length: MONTHS_SHOWN }, (_, index) => new Date(Date.UTC(year, month - MONTHS_SHOWN + index, 1)).toISOString().slice(0, 7));
}

function countMonths(reviews: readonly Review[], now: Date): MonthCount[] {
  const months = monthsUntil(isoInZone(now).slice(0, 7)).map((month) => ({ month, good: 0, low: 0 }));
  const byMonth = new Map(months.map((entry) => [entry.month, entry]));
  for (const review of reviews) {
    const date = new Date(review.criadaEm);
    const entry = Number.isNaN(date.getTime()) ? undefined : byMonth.get(isoInZone(date).slice(0, 7));
    if (!entry) continue;
    if (review.estrelas <= LOW_STARS) entry.low += 1;
    else entry.good += 1;
  }
  return months;
}

export function summarizeReviews(reviews: readonly Review[], now: Date): ReviewsSummary {
  const count = (test: (review: Review) => boolean) => reviews.filter(test).length;
  const total = reviews.length;
  const answered = count((review) => Boolean(review.respostaGoogle));
  const age = (review: Review) => now.getTime() - Date.parse(review.criadaEm);
  return {
    total,
    average: total ? Math.round((reviews.reduce((sum, review) => sum + review.estrelas, 0) / total) * 10) / 10 : null,
    ratings: RATINGS.map((stars) => {
      const found = count((review) => review.estrelas === stars);
      return { stars, count: found, percent: percent(found, total) };
    }),
    answered,
    answeredPercent: percent(answered, total),
    waiting: total - answered,
    waitingLow: count((review) => !review.respostaGoogle && review.estrelas <= LOW_STARS),
    drafts: count((review) => review.fase.tipo === "aguardando"),
    approved: count((review) => review.fase.tipo === "aprovada"),
    created: count((review) => review.sinal === "nova"),
    changed: count((review) => review.sinal === "mudou"),
    last30Days: count((review) => age(review) <= WINDOW_MS),
    previous30Days: count((review) => age(review) > WINDOW_MS && age(review) <= 2 * WINDOW_MS),
    months: countMonths(reviews, now),
  };
}

export type ThemeSides = { praised: ThemeShare[]; criticized: ThemeShare[] };

export function themeSides(themes: readonly ThemeShare[]): ThemeSides {
  return {
    praised: themes.filter((theme) => theme.positive > theme.negative).sort((a, b) => b.positive - a.positive).slice(0, THEMES_PER_SIDE),
    criticized: themes.filter((theme) => theme.negative >= theme.positive && theme.negative > 0).sort((a, b) => b.negative - a.negative).slice(0, THEMES_PER_SIDE),
  };
}
