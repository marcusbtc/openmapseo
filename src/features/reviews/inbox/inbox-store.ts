import "server-only";

import { db } from "@/platform/db/db";

import { addReview, STORED_REVIEW } from "../add-review";
import { correction, leaveToPerson, takeOver, WORKING } from "../auto-reply/auto-reply-rows";
import { inboxRow, inboxWhere, locationsOf, visibleProfiles, type InboxFilter, type InboxProfile, type InboxRow, type InboxState } from "./inbox";
import { reviewLocation, seedRows, storedReviewText } from "./inbox-seed";
import type { ReviewInput } from "@/platform/google-business/replies-api";
import { dropAccountDrafts, storedStages } from "../sync/stage-sync";
import { IN_FLIGHT, isInFlight, rowRank } from "../stages";
import { accountReviewsRoot, readFrom } from "../store";
import type { SyncMark } from "../sync/throttle";

export const CLAIM_MS = 2 * 60_000;
export const STOPPED = "interrompido";

const inNameOrder = <T,>(items: readonly T[], nameOf: (item: T) => string): T[] => [...items].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

export async function inboxProfiles(accountId: string, allowed: readonly string[] | null = null): Promise<InboxProfile[]> {
  const rows = await db.googleProfile.findMany({
    where: { accountId, active: true, googleLocation: { not: null } },
    orderBy: [{ favorite: "desc" }, { name: "asc" }],
    select: { id: true, name: true, googleLocation: true },
  });
  const profiles = rows.flatMap((row) => (row.googleLocation ? [{ id: row.id, name: row.name, location: row.googleLocation }] : []));
  return visibleProfiles(profiles, allowed);
}

export async function linkedLocations(accountId: string): Promise<Set<string>> {
  const rows = await db.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, select: { googleLocation: true } });
  return new Set(rows.flatMap((row) => (row.googleLocation ? [row.googleLocation] : [])));
}

async function copyAccountReviews(accountId: string): Promise<number> {
  const state = await readFrom(accountReviewsRoot(), accountId);
  if (!state.avaliacoes.length) return 0;
  const rows = seedRows(state.avaliacoes, await linkedLocations(accountId));
  if (!rows.length) return 0;
  const existing = await storedStages(accountId, rows.map((row) => row.reviewName));
  const stateOf = new Map(existing.map((row) => [row.reviewName, row.state]));
  const missing = rows.filter((row) => !stateOf.has(row.reviewName));
  const behind = rows.filter((row) => {
    const current = stateOf.get(row.reviewName);
    return current !== undefined && !isInFlight(current) && rowRank(row.state) > rowRank(current);
  });
  if (!missing.length && !behind.length) return 0;
  const now = new Date();
  await takeOver(accountId, { reviewName: { in: behind.map((row) => row.reviewName) } }, now);
  let addedElsewhere = false;
  await db.$transaction(async (tx) => {
    for (const row of inNameOrder([...missing, ...behind], (item) => item.reviewName)) {
      if (!stateOf.has(row.reviewName)) {
        if (await addReview(tx, { accountId, ...row, syncedAt: now })) addedElsewhere = true;
        continue;
      }
      await tx.profileReview.updateMany({
        where: { accountId, reviewName: row.reviewName, state: { notIn: [...IN_FLIGHT] }, OR: [{ autoState: null }, { autoState: { not: WORKING.autoState } }] },
        data: { state: row.state, draft: row.draft, draftCredits: row.draftCredits, publishedAt: row.publishedAt, googleReply: row.googleReply, errorCode: null, errorText: null },
      });
    }
  });
  if (addedElsewhere) await copyAccountReviews(accountId);
  return missing.length + behind.length;
}

const copying = new Map<string, Promise<number>>();

export function copyFromAccountReviews(accountId: string): Promise<number> {
  const running = copying.get(accountId);
  if (running) return running;
  const run = copyAccountReviews(accountId)
    .catch((error: unknown) => {
      console.error("[reviews] copy into the all-profiles list failed", error);
      return 0;
    })
    .finally(() => copying.delete(accountId));
  copying.set(accountId, run);
  return run;
}

export async function mirrorAccountSync(accountId: string, inputs: readonly ReviewInput[], now: Date = new Date()): Promise<void> {
  await copyFromAccountReviews(accountId);
  const locations = await linkedLocations(accountId);
  const byLocation = new Map<string, ReviewInput[]>();
  for (const input of inputs) {
    const location = reviewLocation(input.id);
    if (location && locations.has(location)) byLocation.set(location, [...(byLocation.get(location) ?? []), input]);
  }
  for (const [location, group] of byLocation) {
    await storeReviews(accountId, location, group, now);
    await markSynced(accountId, location, group.length, now);
  }
}

export async function neverFetched(accountId: string, profiles: readonly InboxProfile[]): Promise<boolean> {
  const locations = locationsOf(profiles, { profileId: null });
  if (!locations.length) return false;
  const [rows, synced] = await Promise.all([
    db.profileReview.count({ where: { accountId, location: { in: locations } } }),
    db.reviewSync.count({ where: { accountId, location: { in: locations }, lastSyncAt: { not: null } } }),
  ]);
  return rows === 0 && synced === 0;
}

export async function releaseStale(accountId: string, now: Date = new Date()): Promise<void> {
  await db.profileReview.updateMany({ where: { accountId, state: "drafting", claimedUntil: { lt: now } }, data: { state: "none", claimedUntil: null } });
  await db.profileReview.updateMany({ where: { accountId, state: "publishing", claimedUntil: { lt: now } }, data: { state: "failed", claimedUntil: null, errorCode: STOPPED, errorText: null } });
}

export type InboxPage = { total: number; rows: InboxRow[] };

export async function listInbox(accountId: string, profiles: readonly InboxProfile[], filter: InboxFilter, page: { offset: number; limit: number }): Promise<InboxPage> {
  await copyFromAccountReviews(accountId);
  await releaseStale(accountId);
  const where = inboxWhere(accountId, locationsOf(profiles, filter), filter);
  const [total, records] = await Promise.all([
    db.profileReview.count({ where }),
    db.profileReview.findMany({ where, orderBy: [{ reviewedAt: "desc" }, { id: "asc" }], skip: page.offset, take: page.limit }),
  ]);
  return { total, rows: records.map((record) => inboxRow(record, profiles)) };
}

export async function draftableNames(accountId: string, profiles: readonly InboxProfile[], filter: { profileId: string | null; minStars: number }, limit: number): Promise<string[]> {
  await copyFromAccountReviews(accountId);
  const where = inboxWhere(accountId, locationsOf(profiles, filter), { profileId: filter.profileId, stars: [1, 2, 3, 4, 5].filter((n) => n >= filter.minStars), replied: false, states: ["none"], since: null, until: null });
  const rows = await db.profileReview.findMany({ where, orderBy: [{ reviewedAt: "desc" }, { id: "asc" }], take: limit, select: { reviewName: true } });
  return rows.map((row) => row.reviewName);
}

export async function countDraftable(accountId: string, profiles: readonly InboxProfile[], filter: { profileId: string | null; minStars: number }): Promise<number> {
  await copyFromAccountReviews(accountId);
  const where = inboxWhere(accountId, locationsOf(profiles, filter), { profileId: filter.profileId, stars: [1, 2, 3, 4, 5].filter((n) => n >= filter.minStars), replied: false, states: ["none"], since: null, until: null });
  return db.profileReview.count({ where });
}

export async function queueRows(accountId: string, profiles: readonly InboxProfile[], states: readonly InboxState[], limit = 100): Promise<InboxRow[]> {
  await copyFromAccountReviews(accountId);
  await releaseStale(accountId);
  const records = await db.profileReview.findMany({
    where: { accountId, location: { in: locationsOf(profiles, { profileId: null }) }, state: { in: [...states] } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: limit,
  });
  return records.map((record) => inboxRow(record, profiles));
}

export async function recentlyPublished(accountId: string, profiles: readonly InboxProfile[], since: Date, limit = 50): Promise<InboxRow[]> {
  const records = await db.profileReview.findMany({
    where: { accountId, location: { in: locationsOf(profiles, { profileId: null }) }, state: "published", publishedAt: { gte: since } },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take: limit,
  });
  return records.map((record) => inboxRow(record, profiles));
}

export async function syncMarks(accountId: string): Promise<Map<string, SyncMark & { errorCode: string | null; reviewCount: number; failures: number }>> {
  const rows = await db.reviewSync.findMany({ where: { accountId } });
  return new Map(rows.map((row) => [row.location, { lastSyncAt: row.lastSyncAt, nextAllowedAt: row.nextAllowedAt, errorCode: row.errorCode, reviewCount: row.reviewCount, failures: row.failures }]));
}

export async function markSynced(accountId: string, location: string, reviewCount: number, now: Date): Promise<void> {
  const data = { lastSyncAt: now, nextAllowedAt: null, failures: 0, errorCode: null, reviewCount };
  await db.reviewSync.upsert({ where: { accountId_location: { accountId, location } }, create: { accountId, location, ...data }, update: data });
}

export async function markSyncFailed(accountId: string, location: string, errorCode: string, until: (failures: number) => Date): Promise<Date> {
  const current = await db.reviewSync.findUnique({ where: { accountId_location: { accountId, location } }, select: { failures: true } });
  const failures = (current?.failures ?? 0) + 1;
  const nextAllowedAt = until(failures);
  await db.reviewSync.upsert({ where: { accountId_location: { accountId, location } }, create: { accountId, location, failures, errorCode, nextAllowedAt }, update: { failures, errorCode, nextAllowedAt } });
  return nextAllowedAt;
}

export async function storeReviews(accountId: string, location: string, inputs: readonly ReviewInput[], now: Date): Promise<ReviewInput[]> {
  const names = inputs.map((input) => input.id);
  const existing = await db.profileReview.findMany({ where: { accountId, reviewName: { in: names } }, select: { reviewName: true, ...STORED_REVIEW } });
  const byName = new Map(existing.map((row) => [row.reviewName, row]));
  const created = new Set<ReviewInput>();
  await db.$transaction(async (tx) => {
    for (const input of inNameOrder(inputs, (item) => item.id)) {
      const reviewedAt = new Date(input.createdAt);
      if (Number.isNaN(reviewedAt.getTime())) continue;
      const fields = {
        location,
        author: input.author.slice(0, 120),
        stars: input.stars,
        text: storedReviewText(input.text),
        reviewedAt,
        syncedAt: now,
      };
      const current = byName.get(input.id) ?? (await addReview(tx, { accountId, reviewName: input.id, googleReply: input.googleReply, ...fields }));
      if (!current) {
        created.add(input);
        continue;
      }
      const review = { accountId, reviewName: input.id };
      await tx.profileReview.update({ where: { accountId_reviewName: review }, data: input.googleReply === null ? fields : { ...fields, googleReply: input.googleReply } });
      if (input.googleReply === null) await tx.profileReview.updateMany({ where: { ...review, state: { not: "published" } }, data: { googleReply: null } });
      const corrected = correction(current.draft, current, { ...fields, reply: input.googleReply }, now);
      if (corrected) await tx.profileReview.updateMany({ where: { accountId, reviewName: input.id, state: { in: ["awaiting", "approved", "failed"] }, autoState: { in: [...corrected.from] } }, data: corrected.data });
    }
  });
  return inputs.filter((input) => created.has(input));
}

export async function discardDrafts(accountId: string, names: readonly string[], locations: readonly string[]): Promise<number> {
  const where = { accountId, reviewName: { in: [...names] }, location: { in: [...locations] }, state: { in: ["awaiting", "approved", "failed"] } };
  const chosen = await db.profileReview.findMany({ where, select: { reviewName: true } });
  if (!chosen.length) return 0;
  await leaveToPerson(accountId, where, new Date());
  const done = await db.profileReview.updateMany({ where: { ...where, reviewName: { in: chosen.map((row) => row.reviewName) } }, data: { state: "none", draft: null, errorCode: null, errorText: null } });
  await dropAccountDrafts(accountId, chosen.map((row) => row.reviewName));
  return done.count;
}

export async function queuedCount(accountId: string, locations: readonly string[] | null = null): Promise<number> {
  return db.profileReview.count({ where: { accountId, state: { in: ["awaiting", "approved", "failed", "publishing"] }, ...(locations ? { location: { in: [...locations] } } : {}) } });
}
