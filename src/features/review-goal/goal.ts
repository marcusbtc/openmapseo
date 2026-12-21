export const RATING_MIN = 1;
export const RATING_MAX = 5;
export const COUNT_MAX = 1_000_000;
export const TARGET_DEFAULT = 4.8;

export type GoalInput = { rating: number; count: number; target: number };

export type Goal = { needed: number | null; reachable: boolean; average: number };

export type GoalInputError = "rating" | "count" | "target";

const EPSILON = 1e-9;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function reviewGoal({ rating, count, target }: GoalInput): Goal {
  if (count === 0) return { needed: 1, reachable: true, average: RATING_MAX };
  if (rating + EPSILON >= target) return { needed: 0, reachable: true, average: round2(rating) };
  if (target >= RATING_MAX) return { needed: null, reachable: false, average: round2(rating) };
  const needed = Math.ceil((count * (target - rating)) / (RATING_MAX - target) - EPSILON);
  return { needed, reachable: true, average: round2((rating * count + RATING_MAX * needed) / (count + needed)) };
}

export function recoverFromOneStar(rating: number): number {
  return Math.ceil((rating - RATING_MIN) / (RATING_MAX - rating) - EPSILON);
}

function decimal(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

export function readGoalInput(raw: { rating?: unknown; count?: unknown; target?: unknown }): { ok: true; input: GoalInput } | { ok: false; error: GoalInputError } {
  const count = decimal(raw.count);
  if (count === null || !Number.isInteger(count) || count < 0 || count > COUNT_MAX) return { ok: false, error: "count" };
  const blank = raw.rating === undefined || raw.rating === null || (typeof raw.rating === "string" && raw.rating.trim() === "");
  const rating = blank ? 0 : decimal(raw.rating);
  if (rating === null) return { ok: false, error: "rating" };
  if (count === 0 ? rating !== 0 && (rating < RATING_MIN || rating > RATING_MAX) : rating < RATING_MIN || rating > RATING_MAX) return { ok: false, error: "rating" };
  const target = decimal(raw.target);
  if (target === null || target < RATING_MIN || target > RATING_MAX) return { ok: false, error: "target" };
  return { ok: true, input: { rating: count === 0 ? 0 : rating, count, target } };
}

export type Rival = { name: string; rating: number | null; reviewCount: number | null };

export type RivalGap = { name: string; rating: number; reviewCount: number; toMatchRating: number | null; toPassCount: number };

export function compareWithCompetitors(you: { rating: number; count: number }, rivals: readonly Rival[]): RivalGap[] {
  return rivals.flatMap((rival) => {
    if (rival.rating === null || rival.reviewCount === null) return [];
    const match = reviewGoal({ rating: you.rating, count: you.count, target: rival.rating });
    return [{ name: rival.name, rating: rival.rating, reviewCount: rival.reviewCount, toMatchRating: match.needed, toPassCount: Math.max(0, rival.reviewCount - you.count + 1) }];
  });
}
