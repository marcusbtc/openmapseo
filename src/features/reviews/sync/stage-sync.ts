import "server-only";

import { db } from "@/platform/db/db";

import { leaveToPerson, takeOver } from "../auto-reply/auto-reply-rows";
import { stageFields } from "../inbox/inbox-seed";
import type { State } from "../machine";
import { changedPhases, IN_FLIGHT, mergeStages, withoutDrafts, type StoredStage } from "../stages";
import { accountReviewsRoot, readFrom, update } from "../store";

const CHUNK = 500;

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += CHUNK) out.push(items.slice(index, index + CHUNK));
  return out;
}

export async function storedStages(accountId: string, names: readonly string[]): Promise<StoredStage[]> {
  const rows: StoredStage[] = [];
  for (const part of chunks(names)) {
    rows.push(
      ...(await db.profileReview.findMany({
        where: { accountId, reviewName: { in: part } },
        select: { reviewName: true, state: true, draft: true, draftCredits: true, googleReply: true, publishedAt: true },
      })),
    );
  }
  return rows;
}

export async function withStoredStages(accountId: string, state: State): Promise<State> {
  if (!state.avaliacoes.length) return state;
  return mergeStages(state, await storedStages(accountId, state.avaliacoes.map((review) => review.id)));
}

export async function writeStages(accountId: string, before: State, after: State): Promise<number> {
  let written = 0;
  for (const review of changedPhases(before, after)) {
    const fields = stageFields(review);
    const handOver = fields.state === "none" ? leaveToPerson : takeOver;
    await handOver(accountId, { reviewName: review.id }, new Date());
    const done = await db.profileReview.updateMany({
      where: { accountId, reviewName: review.id, state: { notIn: [...IN_FLIGHT] } },
      data: { ...fields, claimedUntil: null, errorCode: null, errorText: null },
    });
    written += done.count;
  }
  return written;
}

export async function updateAccountReviews(accountId: string, change: (state: State) => State): Promise<State> {
  const root = accountReviewsRoot();
  const known = await readFrom(root, accountId);
  const stored = known.avaliacoes.length ? await storedStages(accountId, known.avaliacoes.map((review) => review.id)) : [];
  let before: State = known;
  const after = await update(root, accountId, (state) => {
    before = mergeStages(state, stored);
    return change(before);
  });
  await writeStages(accountId, before, after);
  return after;
}

export async function dropAccountDrafts(accountId: string, names: readonly string[]): Promise<number> {
  if (!names.length) return 0;
  const root = accountReviewsRoot();
  const wanted = new Set(names);
  if (withoutDrafts(await readFrom(root, accountId), wanted).changed === 0) return 0;
  let changed = 0;
  await update(root, accountId, (state) => {
    const next = withoutDrafts(state, wanted);
    changed = next.changed;
    return next.state;
  });
  return changed;
}
