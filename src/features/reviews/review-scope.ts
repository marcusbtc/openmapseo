import "server-only";

import { MAIN_FIRST, mainBusinessId } from "@/features/businesses/main-id";
import { db } from "@/platform/db/db";

import { reviewLocation } from "./inbox/inbox-seed";
import { linkedLocations } from "./inbox/inbox-store";
import type { State } from "./machine";

export type ReviewBusiness = { id: string; googleLocation: string | null };
export type OwnsReview = (id: string) => boolean;

export async function reviewsOf(accountId: string, business: ReviewBusiness, limited: boolean): Promise<OwnsReview> {
  const linked = limited || business.id !== (await mainBusinessId(accountId)) ? null : await linkedLocations(accountId);
  return (id) => {
    const location = reviewLocation(id);
    if (location !== null && location === business.googleLocation) return true;
    return linked !== null && (location === null || !linked.has(location));
  };
}

export function stateOf(state: State, owns: OwnsReview): State {
  const avaliacoes = state.avaliacoes.filter((review) => owns(review.id));
  if (avaliacoes.length === state.avaliacoes.length) return state;
  return { avaliacoes, creditos: avaliacoes.reduce((sum, { fase }) => sum + (fase.tipo === "sem_rascunho" ? 0 : fase.creditos), 0) };
}

export async function reviewOwner(accountId: string, id: string): Promise<{ name: string } | null> {
  const location = reviewLocation(id);
  const find = (where: { googleLocation?: string }) => db.googleProfile.findFirst({ where: { accountId, active: true, ...where }, orderBy: MAIN_FIRST, select: { name: true } });
  return (location ? await find({ googleLocation: location }) : null) ?? find({});
}
