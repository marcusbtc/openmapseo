import { firstSteps, type Gap, type PlanLine, type ProposalFindings, type ProposalOffer } from "@/features/proposals/model";
import { compareWithCompetitors, reviewGoal, TARGET_DEFAULT, RATING_MAX, type RivalGap } from "@/features/review-goal/goal";

export { presentHref, readPresentSource, type PresentSource } from "./link";

const ISSUES_MAX = 5;
const ACTIONS_MAX = 5;
const RIVALS_MAX = 3;

export type GridBand = "top" | "mid" | "low" | "out";

export function gridCells(ranks: ReadonlyArray<number | null>): GridBand[] {
  return ranks.map((rank) => (rank === null ? "out" : rank <= 3 ? "top" : rank <= 10 ? "mid" : "low"));
}

export function reviewTarget(rating: number | null, rivals: ReadonlyArray<number | null>): number | null {
  const ahead = rivals.filter((r): r is number => r !== null && r < RATING_MAX && (rating === null || r > rating));
  if (ahead.length) return Math.max(...ahead);
  return rating === null || rating < TARGET_DEFAULT ? TARGET_DEFAULT : null;
}

export type GridSnapshot = { keyword: string; size: number; ranks: ReadonlyArray<number | null> };

export type Slide =
  | { kind: "cover"; name: string; category: string | null; city: string | null }
  | { kind: "rivals"; rows: Array<{ name: string; you: boolean; rating: number | null; reviewCount: number | null }> }
  | { kind: "health"; score: number; issues: Gap[]; hidden: boolean }
  | { kind: "grid"; snapshot: { keyword: string; size: number; cells: GridBand[] } | null; grids: ProposalFindings["grids"] }
  | { kind: "reviews"; rating: number | null; count: number | null; answeredPct: number | null; target: number | null; needed: number | null; rivals: RivalGap[] }
  | { kind: "actions"; actions: Array<{ title: string; detail: string }>; steps: PlanLine[] }
  | { kind: "offer"; offer: ProposalOffer };

function hasOffer(offer: ProposalOffer | null): offer is ProposalOffer {
  return Boolean(offer && (offer.planName || offer.price || offer.includes.length || offer.notes));
}

export function buildDeck(input: { findings: ProposalFindings; offer: ProposalOffer | null; grid: GridSnapshot | null }): Slide[] {
  const f = input.findings;
  const deck: Slide[] = [{ kind: "cover", name: f.business.name, category: f.business.category, city: f.business.city }];
  const rivals = f.competitors.slice(0, RIVALS_MAX);
  if (rivals.length) {
    deck.push({
      kind: "rivals",
      rows: [{ name: f.business.name, you: true, rating: f.reviews?.rating ?? null, reviewCount: f.reviews?.count ?? null }, ...rivals.map((c) => ({ name: c.name, you: false, rating: c.rating, reviewCount: c.reviewCount }))],
    });
  }
  if (f.health) deck.push({ kind: "health", score: f.health.score, issues: [...f.health.gaps].sort((a, b) => b.pointsLost - a.pointsLost).slice(0, ISSUES_MAX), hidden: f.hidden?.openItems ?? false });
  const snapshot = input.grid && input.grid.ranks.length === input.grid.size * input.grid.size ? { keyword: input.grid.keyword, size: input.grid.size, cells: gridCells(input.grid.ranks) } : null;
  if (snapshot || f.grids.length) deck.push({ kind: "grid", snapshot, grids: f.grids });
  if (!f.hidden && f.reviews && (f.reviews.rating !== null || f.reviews.count !== null)) {
    const rating = f.reviews.rating;
    const count = f.reviews.count ?? 0;
    const target = reviewTarget(rating, rivals.map((c) => c.rating));
    const goal = target === null ? null : reviewGoal({ rating: rating ?? 0, count, target });
    deck.push({
      kind: "reviews",
      rating,
      count: f.reviews.count,
      answeredPct: f.reviews.answeredPct,
      target,
      needed: goal?.reachable ? goal.needed : null,
      rivals: rating === null ? [] : compareWithCompetitors({ rating, count }, rivals),
    });
  }
  const actions = f.actions.slice(0, ACTIONS_MAX);
  if (!f.hidden) deck.push({ kind: "actions", actions, steps: actions.length ? [] : firstSteps(f) });
  if (hasOffer(input.offer)) deck.push({ kind: "offer", offer: input.offer });
  return deck;
}
