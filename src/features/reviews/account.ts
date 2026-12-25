import "server-only";

import { getAppSession } from "@/platform/auth/app-session";
import { accountReviewsRoot, readFrom } from "@/features/reviews/store";
import { stateOf, type OwnsReview } from "@/features/reviews/review-scope";
import { updateAccountReviews, withStoredStages } from "@/features/reviews/sync/stage-sync";
import { currentLanguage } from "@/platform/i18n/server";
import { draftCost, sampleWriter, type Writer, type State, type AiOrigin } from "@/features/reviews/machine";
import { textAi } from "@/platform/ai/saved";
import type { AiConfig } from "@/platform/ai/text";

export type ReviewsContext = {
  accountId: string;
  source: AiOrigin;
  writer: Writer;
  price: 0 | 1;
  ai: AiConfig | null;
  language: string;
};

export async function reviewsContext(): Promise<ReviewsContext | null> {
  const s = await getAppSession();
  if (!s.accountId) return null;
  return accountReviewsContext(s.accountId, await currentLanguage());
}

export async function accountReviewsContext(accountId: string, language: string): Promise<ReviewsContext> {
  const origin: AiOrigin = "nossa";
  const ai = await textAi();
  const sample = sampleWriter(language);
  const writer: Writer = ai ? { source: "real", write: sample.write } : sample;
  return { accountId, source: origin, writer, price: draftCost(origin, writer), ai, language };
}

export async function readAccount(accountId: string): Promise<State> {
  return withStoredStages(accountId, await readFrom(accountReviewsRoot(), accountId));
}

export async function readBusinessReviews(accountId: string, owns: OwnsReview): Promise<State> {
  return withStoredStages(accountId, stateOf(await readFrom(accountReviewsRoot(), accountId), owns));
}

export async function applyAccount(accountId: string, change: (state: State) => State): Promise<State> {
  return updateAccountReviews(accountId, change);
}
