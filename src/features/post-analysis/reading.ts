import "server-only";

import { readCompetitorsState } from "@/features/competitors/store";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import type { PostsResult, PostView } from "@/features/engines/analyses";
import { CACHE_TTL_DAYS, POSTS_READ } from "@/features/engines/flow";
import { targetKey, targetMatches } from "@/features/engines/prices";
import { latestForTarget, readyForTargets } from "@/features/engines/store";
import { targetParams, type Target } from "@/features/extension/target";
import { localParts, todayIn } from "@/features/posts/scheduling/time-zone";
import { db } from "@/platform/db/db";
import type { GooglePost } from "@/platform/google-business/local-posts";
import { MAX_POSTS_PER_PAGE } from "@/platform/google-business/local-posts-api";
import { editState, type EditState } from "@/platform/google-business/posts";
import { APP_TIME_ZONE } from "@/platform/i18n/dates";

import { pulseOf, type PostMark, type Pulse, type Rival } from "./pulse";

const DAY_MS = 86_400_000;
const ENGINE = "postagens";
const REFUSED = "REJECTED";
const MAX_RIVALS = 5;

export type SavedReading = { pulse: Pulse; total: number; name: string | null; posts: PostView[]; readAt: Date; freeUntil: Date };
type LiveReading = { pulse: Pulse; total: number; posts: GooglePost[]; rejected: number };
export type GoogleView = { kind: "live"; reading: LiveReading } | { kind: "unlinked" } | { kind: "problem"; state: Exclude<EditState, { tipo: "conectado" }> };
export type RivalRow = { key: string; name: string; params: Record<string, string>; read: Rival | null };

const freshSince = () => new Date(Date.now() - CACHE_TTL_DAYS * DAY_MS);
const dayOfInstant = (iso: string) => localParts(new Date(iso), APP_TIME_ZONE).day;

function savedMarks(result: PostsResult): PostMark[] {
  const history = (result as Partial<PostsResult>).history;
  return history ?? result.ultimas.flatMap((post) => (post.data ? [{ day: post.data, image: Boolean(post.imagem), button: post.cta !== "none" }] : []));
}

function savedPulse(result: PostsResult): Pulse {
  const marks = savedMarks(result);
  return pulseOf(marks, todayIn(APP_TIME_ZONE), { capped: result.total >= POSTS_READ || marks.length < result.total });
}

export async function savedReading(accountId: string, target: Target | null): Promise<{ running: string | null; reading: SavedReading | null }> {
  if (!targetMatches(ENGINE, target)) return { running: null, reading: null };
  const entry = await latestForTarget(accountId, ENGINE, targetKey(ENGINE, target), freshSince());
  if (entry?.status !== "pronta") return { running: entry?.id ?? null, reading: null };
  const result = entry.result as PostsResult;
  return {
    running: null,
    reading: {
      pulse: savedPulse(result),
      total: result.total,
      name: result.nome,
      posts: result.ultimas,
      readAt: entry.createdAt,
      freeUntil: new Date(entry.createdAt.getTime() + CACHE_TTL_DAYS * DAY_MS),
    },
  };
}

function liveReading(posts: GooglePost[]): LiveReading {
  const shown = posts.filter((post) => post.estado !== REFUSED);
  const marks = shown.flatMap((post) => (post.criadaEm ? [{ day: dayOfInstant(post.criadaEm), image: Boolean(post.imagem), button: Boolean(post.cta) }] : []));
  return { pulse: pulseOf(marks, todayIn(APP_TIME_ZONE), { capped: posts.length >= MAX_POSTS_PER_PAGE }), total: shown.length, posts, rejected: posts.length - shown.length };
}

export async function googleView(accountId: string, locale: string, business: ScopedBusiness): Promise<GoogleView> {
  if (!business.googleLocation) return { kind: "unlinked" };
  const state = await editState(accountId, locale, business.googleLocation, MAX_POSTS_PER_PAGE);
  if (state.tipo === "conectado") return { kind: "live", reading: liveReading(state.postagens) };
  return state.tipo === "desconectado" ? { kind: "unlinked" } : { kind: "problem", state };
}

export async function nextScheduledPost(accountId: string, profileId: string): Promise<Date | null> {
  const row = await db.scheduledPost.findFirst({
    where: { accountId, profileId, status: "scheduled", publishAt: { gt: new Date() } },
    orderBy: { publishAt: "asc" },
    select: { publishAt: true },
  });
  return row?.publishAt ?? null;
}

export async function rivalRows(accountId: string, businessId: string): Promise<RivalRow[]> {
  const { ultima: latest } = await readCompetitorsState(accountId, businessId);
  const targets = (latest?.leitura.competitors ?? []).map(({ name, placeId, latitude, longitude }): Target => ({ mode: null, placeId, cid: null, featureId: null, keyword: null, latitude, longitude, name, hotel: false, limit: null }));
  const readable = targets.filter((target) => targetMatches(ENGINE, target));
  const entries = await readyForTargets(accountId, ENGINE, readable.map((target) => targetKey(ENGINE, target)), freshSince());
  const pulses = new Map(entries.map((entry) => [entry.targetKey, savedPulse(entry.result as PostsResult)]));
  const rows = readable.map((target): RivalRow => {
    const key = targetKey(ENGINE, target);
    const pulse = pulses.get(key);
    const name = target.name ?? "";
    return { key, name, params: targetParams(target), read: pulse ? { name, recent: pulse.recent, last: pulse.last } : null };
  });
  return [...rows.filter((row) => row.read), ...rows.filter((row) => !row.read)].slice(0, MAX_RIVALS);
}
