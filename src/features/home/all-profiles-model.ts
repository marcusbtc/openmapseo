import type { IdItem } from "@/features/health/health";

import { buildSteps, type KeywordMap, type WaitingReviews } from "./dashboard-model";
import type { HomeProfile } from "./model";

export const CARDS_SHOWN = 12;

export type CardStep = { kind: "reviews"; count: number } | { kind: "map" } | { kind: "health" } | { kind: "fix"; item: IdItem };
export type ProfileReadings = { profile: HomeProfile; map: KeywordMap | null; reviews: WaitingReviews | null };
export type ProfileCardData = { profile: HomeProfile; map: KeywordMap | null; step: CardStep | null; needsYou: boolean };
export type ProfilesOverview = { cards: ProfileCardData[]; total: number; needing: number; unread: number; first: string | null };

export function cardStep({ profile, map, reviews }: ProfileReadings): CardStep | null {
  if (reviews) return { kind: "reviews", count: reviews.count };
  if (!map) return { kind: "map" };
  if (!profile.health) return { kind: "health" };
  const fix = buildSteps({ reviews: null, health: profile.health, needsCredits: false }).find((step) => step.kind === "fix");
  return fix ? { kind: "fix", item: fix.item } : null;
}

const isUnread = ({ step }: ProfileCardData) => step?.kind === "map" || step?.kind === "health";
const urgency = (card: ProfileCardData) => (card.needsYou ? 0 : isUnread(card) ? 1 : 2);
const score = ({ profile }: ProfileCardData) => profile.health?.score ?? -1;

export function profilesOverview(readings: readonly ProfileReadings[]): ProfilesOverview {
  const cards = readings
    .map((reading): ProfileCardData => ({ profile: reading.profile, map: reading.map, step: cardStep(reading), needsYou: reading.reviews !== null || reading.profile.state === "ruim" }))
    .sort((a, b) => urgency(a) - urgency(b) || score(a) - score(b));
  return {
    cards: cards.slice(0, CARDS_SHOWN),
    total: cards.length,
    needing: cards.filter((card) => card.needsYou).length,
    unread: cards.filter((card) => !card.needsYou && isUnread(card)).length,
    first: cards[0]?.profile.name ?? null,
  };
}
