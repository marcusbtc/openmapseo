import "server-only";

import { getAppSession } from "@/platform/auth/app-session";
import { accountReviewsRoot, readFrom } from "@/features/reviews/store";
import { updateAccountReviews, withStoredStages } from "@/features/reviews/stage-sync";
import { currentLanguage } from "@/platform/i18n/server";
import { draftCost, sampleWriter, type Writer, type State, type AiOrigin } from "@/features/reviews/machine";
import { auth } from "@/platform/auth/auth";
import { anthropicFromEnv, type AnthropicConfig } from "@/platform/ai/anthropic";
import { prisma } from "@/platform/db/prisma";

export type ReviewsContext = {
  accountId: string;
  telefone: string | null;
  origem: AiOrigin;
  writer: Writer;
  preco: 0 | 1;
  ai: AnthropicConfig | null;
  language: string;
};

export async function reviewsContext(): Promise<ReviewsContext | null> {
  const s = await getAppSession();
  if (!s.accountId) return null;
  const session = await auth();
  let phone: string | null = null;
  if (session?.user?.id) {
    const u = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { phone: true, accountId: true },
    });
    if (u?.accountId === s.accountId) phone = u.phone?.trim() || null;
  }
  return accountReviewsContext(s.accountId, await currentLanguage(), phone);
}

export function accountReviewsContext(accountId: string, language: string, phone: string | null): ReviewsContext {
  const origin: AiOrigin = "nossa";
  const ai = anthropicFromEnv();
  const sample = sampleWriter(language);
  const writer: Writer = ai ? { source: "real", escrever: sample.escrever } : sample;
  return { accountId, telefone: phone, origem: origin, writer, preco: draftCost(origin, writer), ai, language };
}

export async function readAccount(accountId: string): Promise<State> {
  return withStoredStages(accountId, await readFrom(accountReviewsRoot(), accountId));
}

export async function applyAccount(accountId: string, change: (state: State) => State): Promise<State> {
  return updateAccountReviews(accountId, change);
}
