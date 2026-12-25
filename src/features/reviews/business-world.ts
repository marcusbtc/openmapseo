import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { encryptSecret } from "@/platform/ai/vault";
import { db } from "@/platform/db/db";

import { copyFromAccountReviews } from "./inbox/inbox-store";
import { accountReviewsRoot } from "./store";

type Phase = { tipo: string; texto?: string; origem?: string; creditos?: number; em?: string };
type SavedReview = { id: string; autor: string; estrelas: number; texto: string; criadaEm: string; respostaGoogle: string | null; sinal: string; fase: Phase };

export const locationOf = (profileId: string) => `accounts/9/locations/${profileId}`;
export const reviewId = (profileId: string, name: string) => `${locationOf(profileId)}/reviews/${name}`;

export function savedReview(id: string, author: string, phase: Phase = { tipo: "sem_rascunho" }): SavedReview {
  return { id, autor: author, estrelas: 5, texto: `${author} liked the bread.`, criadaEm: "2026-12-01T10:00:00Z", respostaGoogle: null, sinal: "nova", fase: phase };
}

export const waiting = (text: string): Phase => ({ tipo: "aguardando", texto: text, origem: "nossa", creditos: 1 });
export const approved = (text: string): Phase => ({ tipo: "aprovada", texto: text, origem: "nossa", creditos: 1 });
const published = (text: string): Phase => ({ tipo: "publicada", texto: text, origem: "nossa", creditos: 1, em: new Date().toISOString() });

export async function linkToGoogle({ accountId, main, second }: Pick<TwoBusinesses, "accountId" | "main" | "second">): Promise<void> {
  for (const id of [main, second]) await db.googleProfile.update({ where: { id }, data: { googleLocation: locationOf(id) } });
  await db.connectedAccount.create({
    data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.token-for-tests"), externalAccountId: locationOf(main), displayName: "Main on Google", validatedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) },
  });
}

export function saveReviews(accountId: string, reviews: SavedReview[]): void {
  mkdirSync(accountReviewsRoot(), { recursive: true });
  writeFileSync(path.join(accountReviewsRoot(), `${accountId}.json`), JSON.stringify({ avaliacoes: reviews, creditos: 0 }));
}

export async function reviewsInEveryStage(world: Pick<TwoBusinesses, "accountId" | "main" | "second">): Promise<void> {
  await linkToGoogle(world);
  const of = (id: string) => [
    savedReview(reviewId(id, "new"), `New client of ${id}`),
    savedReview(reviewId(id, "waiting"), `Waiting client of ${id}`, waiting(`Waiting reply of ${id}`)),
    savedReview(reviewId(id, "approved"), `Approved client of ${id}`, approved(`Approved reply of ${id}`)),
    { ...savedReview(reviewId(id, "published"), `Published client of ${id}`, published(`Published reply of ${id}`)), respostaGoogle: `Published reply of ${id}` },
  ];
  saveReviews(world.accountId, [...of(world.main), ...of(world.second)]);
  await copyFromAccountReviews(world.accountId);
}
