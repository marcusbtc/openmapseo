import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";

export const STORED_REVIEW = { state: true, googleReply: true, draft: true, stars: true, text: true } as const;

export type StoredReview = Prisma.ProfileReviewGetPayload<{ select: typeof STORED_REVIEW }>;

export async function addReview(client: Prisma.TransactionClient, review: Prisma.ProfileReviewUncheckedCreateInput): Promise<StoredReview | null> {
  const { accountId, reviewName } = review;
  const id = randomUUID();
  const stored = await client.profileReview.upsert({
    where: { accountId_reviewName: { accountId, reviewName } },
    create: { ...review, id },
    update: { accountId },
    select: { id: true, ...STORED_REVIEW },
  });
  return stored.id === id ? null : stored;
}
