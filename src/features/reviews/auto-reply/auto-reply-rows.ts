import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/platform/db/db";

import { sameReply, sameReview, type HeldReason, type ReviewWords } from "./auto-reply-model";
import { openCharge, refundDraft } from "../draft-charge";
import type { InboxState } from "../inbox/inbox";
import { IN_FLIGHT } from "../stages";

type RowWhere = Prisma.ProfileReviewWhereInput;
type RowData = Prisma.ProfileReviewUpdateManyMutationInput;

export type AutoRow = { id: string; accountId: string; draft: string | null };

export const AT_REST: readonly InboxState[] = ["none", "awaiting", "approved", "failed"];

export const WORKING = { autoState: "working" } as const;

const NO_ERROR = { errorCode: null, errorText: null, claimedUntil: null } as const;
const WAITS_FOR_PERSON = { state: "awaiting", ...NO_ERROR } as const;
const NO_DRAFT = { state: "none", draft: null, draftCredits: 0, ...NO_ERROR } as const;

export const autoReference = (id: string) => `review-auto:${id}` as const;

export const heldData = (reason: HeldReason, at: Date) => ({ autoState: "held", autoReason: reason, autoAt: at }) as const;

export const publishedData = (text: string, at: Date) => ({ autoState: "published", autoReason: null, autoText: text, autoAt: at }) as const;

async function hold(id: string, from: readonly InboxState[], reason: HeldReason, at: Date, data: RowData): Promise<boolean> {
  const done = await db.profileReview.updateMany({ where: { id, state: { in: [...from] }, ...WORKING }, data: { ...data, ...heldData(reason, at) } });
  return done.count === 1;
}

async function refundOpenCharge(accountId: string, id: string): Promise<void> {
  const reference = autoReference(id);
  const credits = await openCharge(accountId, reference);
  if (credits > 0) await refundDraft(accountId, credits, reference);
}

export async function dropDraft(row: AutoRow, from: readonly InboxState[], reason: HeldReason, at: Date, data: RowData = {}): Promise<boolean> {
  await refundOpenCharge(row.accountId, row.id);
  return hold(row.id, from, reason, at, { ...NO_DRAFT, ...data });
}

export async function leaveDraft(row: AutoRow, from: readonly InboxState[], reason: HeldReason, at: Date): Promise<boolean> {
  return row.draft ? hold(row.id, from, reason, at, WAITS_FOR_PERSON) : dropDraft(row, from, reason, at);
}

export function correction(draft: string | null, stored: ReviewWords, live: ReviewWords & { reply: string | null }, at: Date): { from: readonly string[]; data: RowData } | null {
  if (!draft) return null;
  if (live.reply !== null && sameReply(live.reply, draft)) return { from: ["working", "held"], data: sentData(live.reply, at) };
  if (!sameReview(stored, live)) return { from: ["working"], data: { ...WAITS_FOR_PERSON, ...heldData("review_changed", at) } };
  return null;
}

export async function leaveFailed(row: AutoRow, reason: HeldReason, at: Date): Promise<boolean> {
  return hold(row.id, ["failed"], reason, at, {});
}

export function sentData(text: string, at: Date) {
  return { ...NO_ERROR, state: "published", googleReply: text, publishedAt: at, ...publishedData(text, at) };
}

export async function recordSent(id: string, from: readonly InboxState[], text: string, at: Date): Promise<boolean> {
  const done = await db.profileReview.updateMany({ where: { id, state: { in: [...from] }, ...WORKING }, data: sentData(text, at) });
  return done.count === 1;
}

export async function standDown(accountId: string, where: RowWhere, reason: HeldReason, at: Date): Promise<number> {
  const rows = await db.profileReview.findMany({ where: { AND: [where, { accountId, state: { notIn: [...IN_FLIGHT] }, ...WORKING }] }, select: { id: true, accountId: true, draft: true } });
  let held = 0;
  for (const row of rows) if (await leaveDraft(row, AT_REST, reason, at)) held += 1;
  return held;
}

export function takeOver(accountId: string, where: RowWhere, at: Date): Promise<number> {
  return standDown(accountId, where, "person", at);
}

export async function leaveToPerson(accountId: string, where: RowWhere, at: Date): Promise<void> {
  await takeOver(accountId, where, at);
  await db.profileReview.updateMany({ where: { AND: [where, { accountId, autoState: null }] }, data: heldData("person", at) });
}
