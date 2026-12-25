import "server-only";

import { db } from "@/platform/db/db";
import type { PublishResult } from "@/platform/google-business/local-posts-api";
import { preparePost, publishPost } from "@/platform/google-business/posts";
import { reportJobError } from "@/platform/observability/jobs";

import { dirPosts } from "../archive";
import { googleInputOf } from "../google-post/google-input";
import { apply, dayOf, type PostSchedule, type Post, type PostErrorCode } from "../model";
import { businessForSchedule, businessTarget, pauseSchedule, soleLinkedBusiness } from "../post-business";
import { readPublications, recordPublication } from "../published";
import { earlierAttempt, listWithGoogle, mayBeOnGoogle, STOPPED, type EarlierAttempt, type ListGooglePosts } from "./already-on-google";
import { readAccountSchedule, serialized, storeAccountSchedule } from "./schedule";
import { afterFailure, checkWhen, CLAIM_MS, type WhenProblem } from "../schedule-rules";
import { readSchedules, scheduleView } from "./schedule-store";
import { isClockTime, isTimeZone, zonedInstant } from "./time-zone";

const NETWORK = "GOOGLE_BUSINESS" as const;
const BATCH = 50;

export type PublishDeps = {
  publish: (accountId: string, language: string, post: Post, target: string, location: string) => Promise<PublishResult>;
  list: ListGooglePosts;
  notify: (accountId: string, failure: { postId: string; title: string; code: string; detail: string | null }) => Promise<void>;
};

async function publishWithGoogle(accountId: string, language: string, post: Post, target: string, location: string): Promise<PublishResult> {
  const input = googleInputOf(post);
  const preview = preparePost(accountId, target, input, location);
  if (!preview.ok) return { ok: false, erro: preview.erro };
  return publishPost(accountId, language, { alvo: target, input, assinatura: preview.assinatura, confirmed: true }, location);
}

async function notifyWithAlerts(accountId: string, failure: { postId: string; title: string; code: string; detail: string | null }): Promise<void> {
  const { alertPostFailed } = await import("@/features/alerts/service");
  await alertPostFailed(accountId, failure);
}

const realPublishDeps = (): PublishDeps => ({ publish: publishWithGoogle, list: listWithGoogle, notify: notifyWithAlerts });

export async function googleConnected(accountId: string): Promise<boolean> {
  const row = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  return Boolean(row?.validatedAt);
}

export type ScheduleRequest = { id: string; day?: string; time: string; timeZone?: string; language: string; profileId?: string; allowed?: readonly string[] | null };

export type ScheduleProblem = PostErrorCode | WhenProblem | "ilegivel" | "conta" | "google" | "ocupado" | "publicado" | "perfil";

export type ScheduleOutcome = { ok: true; schedule: PostSchedule; post: Post } | { ok: false; error: ScheduleProblem };

function movedApproved(schedule: PostSchedule, post: Post, day: string): { ok: true; schedule: PostSchedule } | { ok: false; error: PostErrorCode } {
  const target = dayOf(day);
  if (!target) return { ok: false, error: "dia" };
  return { ok: true, schedule: { ...schedule, posts: schedule.posts.map((item) => (item.id === post.id ? { ...item, dia: target } : item)) } };
}

function approvedOn(schedule: PostSchedule, id: string, day: string | undefined, nowIso: string, waiting: boolean): { ok: true; schedule: PostSchedule } | { ok: false; error: PostErrorCode } {
  const post = schedule.posts.find((item) => item.id === id);
  if (!post) return { ok: false, error: "fora" };
  let current = schedule;
  if (day && day !== post.dia) {
    if (post.fase === "aprovado") return waiting ? movedApproved(current, post, day) : { ok: false, error: "reabrirAntes" };
    const moved = apply(current, { tipo: "mover", id, dia: day });
    if (!moved.ok) return { ok: false, error: moved.erro };
    current = moved.schedule;
  }
  const approved = apply(current, { tipo: "aprovar", id, now: nowIso });
  return approved.ok ? { ok: true, schedule: approved.schedule } : { ok: false, error: approved.erro };
}

export async function schedulePost(accountId: string, request: ScheduleRequest, now: Date = new Date(), connected: (accountId: string) => Promise<boolean> = googleConnected): Promise<ScheduleOutcome> {
  if (!isClockTime(request.time)) return { ok: false, error: "hora" };
  if (!(await connected(accountId))) return { ok: false, error: "google" };
  return serialized<ScheduleOutcome>(accountId, async () => {
    const reading = await readAccountSchedule(accountId);
    if (!reading.ok) return { ok: false, error: reading.erro };
    const timeZone = request.timeZone ?? reading.schedule.timeZone;
    if (!isTimeZone(timeZone)) return { ok: false, error: "fuso" };
    const existing = await db.scheduledPost.findUnique({ where: { accountId_postId: { accountId, postId: request.id } } });
    if (existing?.status === "publishing") return { ok: false, error: "ocupado" };
    if (existing?.status === "published") return { ok: false, error: "publicado" };
    const approved = approvedOn(reading.schedule, request.id, request.day, now.toISOString(), existing?.status === "scheduled" || existing?.status === "paused");
    if (!approved.ok) return approved;
    const found = approved.schedule.posts.find((item) => item.id === request.id)!;
    const profileId = await scheduleBusiness(accountId, request, found, existing?.profileId ?? null);
    if (!profileId.ok) return profileId;
    const post: Post = { ...found, profileId: profileId.id };
    const publishAt = zonedInstant(post.dia, request.time, timeZone);
    if (!publishAt) return { ok: false, error: "hora" };
    const when = checkWhen(publishAt, now);
    if (when) return { ok: false, error: when };
    const schedule: PostSchedule = { ...approved.schedule, timeZone, posts: approved.schedule.posts.map((item) => (item.id === post.id ? post : item)) };
    await storeAccountSchedule(accountId, schedule);
    const data = {
      profileId: profileId.id,
      publishAt,
      localDay: post.dia,
      localTime: request.time,
      timeZone,
      language: request.language,
      status: "scheduled",
      attempts: 0,
      nextAttemptAt: publishAt,
      claimedUntil: null,
      errorCode: mayBeOnGoogle(existing?.errorCode) ? existing.errorCode : null,
      errorText: null,
      googleName: null,
      publishedAt: null,
    };
    await db.scheduledPost.upsert({ where: { accountId_postId: { accountId, postId: request.id } }, create: { accountId, postId: request.id, ...data }, update: data });
    return { ok: true, schedule, post };
  });
}

async function scheduleBusiness(accountId: string, request: ScheduleRequest, post: Post, stored: string | null): Promise<{ ok: true; id: string } | { ok: false; error: "perfil" | "publicado" }> {
  const chosen = request.profileId ?? post.profileId ?? stored ?? (await soleLinkedBusiness(accountId));
  if (!chosen || (request.allowed && !request.allowed.includes(chosen))) return { ok: false, error: "perfil" };
  if (!(await businessTarget(accountId, chosen)).ok) return { ok: false, error: "perfil" };
  if (post.profileId && post.profileId !== chosen && (await readPublications(dirPosts(), accountId))[post.id]) return { ok: false, error: "publicado" };
  return { ok: true, id: chosen };
}

export type CancelOutcome = { ok: true } | { ok: false; error: "fora" | "ocupado" };

export async function cancelSchedule(accountId: string, postId: string): Promise<CancelOutcome> {
  const row = await db.scheduledPost.findUnique({ where: { accountId_postId: { accountId, postId } }, select: { status: true } });
  if (!row || row.status === "published") return { ok: false, error: "fora" };
  const dropped = await db.scheduledPost.deleteMany({ where: { accountId, postId, status: { in: ["scheduled", "failed", "paused"] } } });
  return dropped.count ? { ok: true } : { ok: false, error: "ocupado" };
}

export type RunSummary = { due: number; published: number; retried: number; failed: number; dropped: number; stopped: number; paused: number };

async function claim(id: string, now: Date): Promise<boolean> {
  const claimed = await db.scheduledPost.updateMany({
    where: { id, status: "scheduled", nextAttemptAt: { lte: now } },
    data: { status: "publishing", claimedUntil: new Date(now.getTime() + CLAIM_MS), attempts: { increment: 1 } },
  });
  return claimed.count === 1;
}

async function releaseStopped(now: Date, deps: PublishDeps): Promise<{ stopped: number; published: number }> {
  const stuck = await db.scheduledPost.findMany({ where: { status: "publishing", claimedUntil: { lt: now } }, take: BATCH });
  const released = { stopped: 0, published: 0 };
  for (const row of stuck) {
    const earlier = await stoppedAttempt(row, deps);
    if (earlier.known && earlier.post) {
      await savePublished(row, earlier.post.name);
      released.published += 1;
      continue;
    }
    const marked = await db.scheduledPost.updateMany({
      where: { id: row.id, status: "publishing", claimedUntil: { lt: now } },
      data: { status: "failed", claimedUntil: null, errorCode: STOPPED, errorText: null },
    });
    if (!marked.count) continue;
    released.stopped += 1;
    await notifySafely(deps, row.accountId, row.postId, STOPPED, null);
  }
  return released;
}

async function stoppedAttempt(row: ScheduledRow, deps: PublishDeps): Promise<EarlierAttempt> {
  try {
    const reading = await readAccountSchedule(row.accountId);
    const post = reading.ok ? reading.schedule.posts.find((item) => item.id === row.postId) : undefined;
    const business = post ? await businessForSchedule(row.accountId, row, post) : null;
    return post && business?.ok ? await earlierAttempt(deps.list, row, post, business.location) : { known: false };
  } catch (error) {
    await reportJobError("scheduled-posts", error, { accountId: row.accountId });
    return { known: false };
  }
}

async function savePublished(row: Pick<ScheduledRow, "id" | "accountId" | "postId">, googleName: string): Promise<void> {
  const publishedAt = new Date();
  await db.scheduledPost.updateMany({
    where: { id: row.id, status: "publishing" },
    data: { status: "published", claimedUntil: null, googleName, publishedAt, errorCode: null, errorText: null },
  });
  await recordPublication(dirPosts(), row.accountId, row.postId, { at: publishedAt.toISOString(), googleName });
}

async function notifySafely(deps: PublishDeps, accountId: string, postId: string, code: string, detail: string | null): Promise<void> {
  try {
    const reading = await readAccountSchedule(accountId);
    const title = reading.ok ? (reading.schedule.posts.find((post) => post.id === postId)?.titulo ?? postId) : postId;
    await deps.notify(accountId, { postId, title, code, detail });
  } catch (error) {
    await reportJobError("scheduled-posts", error, { accountId });
  }
}

type ScheduledRow = { id: string; accountId: string; postId: string; profileId: string | null; language: string; attempts: number; errorCode: string | null; createdAt: Date };

async function publishOnce(row: ScheduledRow, post: Post, target: string, location: string, deps: PublishDeps): Promise<PublishResult> {
  if (target === "novo" && mayBeOnGoogle(row.errorCode)) {
    const earlier = await earlierAttempt(deps.list, row, post, location);
    if (!earlier.known) return { ok: false, erro: "indisponivel" };
    if (earlier.post) return { ok: true, post: earlier.post };
  }
  return deps.publish(row.accountId, row.language, post, target, location);
}

async function publishClaimed(row: ScheduledRow, now: Date, deps: PublishDeps): Promise<"published" | "retried" | "failed" | "dropped" | "paused"> {
  const reading = await readAccountSchedule(row.accountId);
  const post = reading.ok ? reading.schedule.posts.find((item) => item.id === row.postId) : undefined;
  if (!post || post.fase !== "aprovado") {
    await db.scheduledPost.deleteMany({ where: { id: row.id, status: "publishing" } });
    return "dropped";
  }
  const business = await businessForSchedule(row.accountId, row, post);
  if (!business.ok) {
    if (await pauseSchedule(row.id, "publishing", business.reason, row.attempts)) await notifySafely(deps, row.accountId, row.postId, business.reason, null);
    return "paused";
  }
  const publication = (await readPublications(dirPosts(), row.accountId))[row.postId];
  const target = publication?.googleName ?? "novo";
  let result: PublishResult;
  try {
    result = await publishOnce(row, post, target, business.location, deps);
  } catch (error) {
    await reportJobError("scheduled-posts", error, { accountId: row.accountId });
    result = { ok: false, erro: "indisponivel" };
  }
  const attempts = row.attempts + 1;
  if (!result.ok && result.erro === "nada_mudou" && publication) {
    result = { ok: true, post: { name: publication.googleName, tipo: "STANDARD", editavel: true, estado: null, criadaEm: null, link: null, texto: googleInputOf(post).texto as string, cta: null, ctaUrl: null, imagem: null } };
  }
  if (result.ok) {
    await savePublished(row, result.post.name);
    return "published";
  }
  const detail = result.detalhe ?? null;
  const step = afterFailure(attempts, result.erro, now);
  if (step.state === "scheduled") {
    await db.scheduledPost.updateMany({
      where: { id: row.id, status: "publishing" },
      data: { status: "scheduled", claimedUntil: null, nextAttemptAt: step.nextAttemptAt, errorCode: result.erro, errorText: detail },
    });
    return "retried";
  }
  await db.scheduledPost.updateMany({ where: { id: row.id, status: "publishing" }, data: { status: "failed", claimedUntil: null, errorCode: result.erro, errorText: detail } });
  await notifySafely(deps, row.accountId, row.postId, result.erro, detail);
  return "failed";
}

export async function runDuePosts(now: Date = new Date(), deps: PublishDeps = realPublishDeps()): Promise<RunSummary> {
  const summary: RunSummary = { due: 0, published: 0, retried: 0, failed: 0, dropped: 0, stopped: 0, paused: 0 };
  Object.assign(summary, await releaseStopped(now, deps));
  const due = await db.scheduledPost.findMany({ where: { status: "scheduled", nextAttemptAt: { lte: now } }, orderBy: { nextAttemptAt: "asc" }, take: BATCH });
  summary.due = due.length;
  for (const row of due) {
    if (!(await claim(row.id, now))) continue;
    const outcome = await publishClaimed(row, now, deps);
    summary[outcome] += 1;
  }
  return summary;
}

export async function markPublishedNow(accountId: string, postId: string, googleName: string, at: Date): Promise<void> {
  await db.scheduledPost.updateMany({
    where: { accountId, postId, status: { in: ["scheduled", "failed", "paused"] } },
    data: { status: "published", claimedUntil: null, googleName, publishedAt: at, errorCode: null, errorText: null },
  });
}

export async function scheduleOf(accountId: string, postId: string) {
  const row = await db.scheduledPost.findUnique({ where: { accountId_postId: { accountId, postId } } });
  return row ? scheduleView(row) : null;
}

export { readSchedules };
