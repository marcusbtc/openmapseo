import "server-only";

import { reviewLocation } from "./inbox-seed";
import { inboxProfiles, queuedCount } from "./inbox-store";
import type { State } from "./machine";

export type ReviewScope = { accountId: string; perfis: readonly string[] | null };

export async function reviewLocations(scope: ReviewScope): Promise<string[] | null> {
  if (!scope.perfis) return null;
  return [...new Set((await inboxProfiles(scope.accountId, scope.perfis)).map((profile) => profile.location))];
}

export function reviewVisible(id: string, locations: readonly string[] | null): boolean {
  if (!locations) return true;
  const location = reviewLocation(id);
  return location !== null && locations.includes(location);
}

export function visibleState(state: State, locations: readonly string[] | null): State {
  return locations ? { ...state, avaliacoes: state.avaliacoes.filter((review) => reviewVisible(review.id, locations)) } : state;
}

export async function scopedQueuedCount(scope: ReviewScope): Promise<number> {
  return queuedCount(scope.accountId, await reviewLocations(scope));
}
