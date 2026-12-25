import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import type { Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import type { PostSchedule, Post } from "./model";
import type { PostHomes, PostReach } from "./post-scope";
import { changeAccountScheduleWith, readAccountSchedule } from "./scheduling/schedule";
import type { BusinessPause } from "./schedule-rules";

export type PostBusiness = { ok: true; profileId: string; location: string } | { ok: false; reason: BusinessPause };

export async function postHomes(accountId: string): Promise<PostHomes> {
  const [main, active] = await Promise.all([mainBusinessId(accountId), db.googleProfile.findMany({ where: { accountId, active: true }, select: { id: true } })]);
  return { main, active: new Set(active.map((business) => business.id)) };
}

export async function postReach(scope: Pick<Scope, "accountId" | "profiles">): Promise<PostReach> {
  return { allowed: scope.profiles, main: await mainBusinessId(scope.accountId) };
}

export async function businessTarget(accountId: string, profileId: string): Promise<PostBusiness> {
  const business = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { active: true, googleLocation: true } });
  if (!business) return { ok: false, reason: "business_missing" };
  if (!business.active) return { ok: false, reason: "business_inactive" };
  if (!business.googleLocation) return { ok: false, reason: "business_unlinked" };
  return { ok: true, profileId, location: business.googleLocation };
}

export async function soleLinkedBusiness(accountId: string): Promise<string | null> {
  const linked = await db.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, select: { id: true }, take: 2 });
  return linked.length === 1 ? linked[0]!.id : null;
}

function withBusiness(schedule: PostSchedule, profileId: string, only: string | null): PostSchedule | null {
  let changed = false;
  const posts = schedule.posts.map((post) => {
    if (post.profileId || (only !== null && post.id !== only)) return post;
    changed = true;
    return { ...post, profileId };
  });
  return changed ? { ...schedule, posts } : null;
}

async function givePostBusiness(accountId: string, profileId: string, only: string | null): Promise<void> {
  await changeAccountScheduleWith(accountId, (schedule) => withBusiness(schedule, profileId, only));
}

export async function settleLegacyBusinesses(accountId: string): Promise<void> {
  const reading = await readAccountSchedule(accountId);
  if (!reading.ok) return;
  const businessOf = new Map(reading.schedule.posts.map((post) => [post.id, post.profileId ?? null]));
  const rows = await db.scheduledPost.findMany({ where: { accountId, profileId: null }, select: { id: true, postId: true, status: true } });
  if (!rows.length && reading.schedule.posts.every((post) => post.profileId)) return;
  const sole = await soleLinkedBusiness(accountId);
  if (sole) await givePostBusiness(accountId, sole, null);
  for (const row of rows) {
    const profileId = businessOf.get(row.postId) ?? sole;
    if (profileId) await db.scheduledPost.updateMany({ where: { id: row.id, profileId: null }, data: { profileId } });
    else if (row.status === "scheduled") await pauseSchedule(row.id, "scheduled", "business_choose");
  }
}

export async function pauseSchedule(id: string, from: string, reason: BusinessPause, attempts?: number): Promise<boolean> {
  const paused = await db.scheduledPost.updateMany({
    where: { id, status: from },
    data: { status: "paused", claimedUntil: null, errorCode: reason, errorText: null, ...(attempts === undefined ? {} : { attempts }) },
  });
  return paused.count === 1;
}

export async function businessForSchedule(accountId: string, row: { id: string; profileId: string | null }, post: Post): Promise<PostBusiness> {
  if (row.profileId && post.profileId && row.profileId !== post.profileId) return { ok: false, reason: "business_choose" };
  const profileId = row.profileId ?? post.profileId ?? (await soleLinkedBusiness(accountId));
  if (!profileId) return { ok: false, reason: "business_choose" };
  const target = await businessTarget(accountId, profileId);
  if (!target.ok) return target;
  if (!row.profileId) await db.scheduledPost.updateMany({ where: { id: row.id, profileId: null }, data: { profileId } });
  if (!post.profileId) await givePostBusiness(accountId, profileId, post.id);
  return target;
}
