import type { Filter, PhaseKind, Review, Stars } from "@/features/reviews/machine";

export type Search = Record<string, string | string[] | undefined>;
export type SortOrder = "newest" | "oldest" | "lowest";
export type ReviewsView = "all" | "waiting" | "drafts" | "approved" | "answered" | "changed";

export const REVIEWS_PER_STEP = 20;
export const LIST_ANCHOR = "#reviews-list";
const LOW_RATINGS: Stars[] = [1, 2, 3];
export const SORT_ORDERS: readonly SortOrder[] = ["newest", "oldest", "lowest"];

const KEYS = ["e", "f", "m", "s", "o", "n"] as const;
type Key = (typeof KEYS)[number];
type Changes = Partial<Record<Key, string | null>>;

const VIEW_CHANGES: Record<ReviewsView, Changes> = {
  all: {},
  waiting: { s: "1" },
  drafts: { f: "aguardando" },
  approved: { f: "aprovada" },
  answered: { s: "2" },
  changed: { m: "1" },
};

export function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function ratingsOf(value: string | undefined): Stars[] | null {
  if (value === "low") return LOW_RATINGS;
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return [n];
  return null;
}

function phaseOf(value: string | undefined): PhaseKind | null {
  if (value === "sem_rascunho" || value === "aguardando" || value === "aprovada" || value === "publicada") return value;
  return null;
}

export function filterOf(sp: Search): Filter {
  return {
    stars: ratingsOf(firstValue(sp.e)),
    phase: phaseOf(firstValue(sp.f)),
    changeOnly: firstValue(sp.m) === "1",
    onlyUnansweredGoogle: firstValue(sp.s) === "1",
    onlyAnsweredGoogle: firstValue(sp.s) === "2",
  };
}

export function sortOf(sp: Search): SortOrder {
  const value = firstValue(sp.o);
  return value === "oldest" || value === "lowest" ? value : "newest";
}

export function viewOf(filter: Filter): ReviewsView | null {
  const active: ReviewsView[] = [];
  if (filter.changeOnly) active.push("changed");
  if (filter.onlyUnansweredGoogle) active.push("waiting");
  if (filter.onlyAnsweredGoogle) active.push("answered");
  if (filter.phase === "aguardando") active.push("drafts");
  if (filter.phase === "aprovada") active.push("approved");
  if (active.length === 0) return filter.phase ? null : "all";
  return active.length === 1 && (!filter.phase || active[0] === "drafts" || active[0] === "approved") ? active[0]! : null;
}

export function shownOf(sp: Search): number {
  const wanted = Number(firstValue(sp.n));
  return Number.isInteger(wanted) && wanted > REVIEWS_PER_STEP ? wanted : REVIEWS_PER_STEP;
}

const timeOf = (review: Review) => Date.parse(review.criadaEm) || 0;

export function sortReviews(list: readonly Review[], order: SortOrder): Review[] {
  const newestFirst = (a: Review, b: Review) => timeOf(b) - timeOf(a);
  if (order === "oldest") return [...list].sort((a, b) => timeOf(a) - timeOf(b));
  if (order === "lowest") return [...list].sort((a, b) => a.estrelas - b.estrelas || newestFirst(a, b));
  return [...list].sort(newestFirst);
}

export function hrefOf(sp: Search, changes: Changes): string {
  const kept: Search = "n" in changes || Object.keys(changes).length === 0 ? sp : { ...sp, n: undefined };
  const q = new URLSearchParams();
  for (const key of KEYS) {
    const value = key in changes ? changes[key] : firstValue(kept[key]);
    if (value) q.set(key, value);
  }
  const text = q.toString();
  return text ? `/app/reviews?${text}` : "/app/reviews";
}

export function viewHref(sp: Search, view: ReviewsView): string {
  return hrefOf(sp, { f: null, m: null, s: null, ...VIEW_CHANGES[view] });
}
