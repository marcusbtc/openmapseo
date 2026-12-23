import "server-only";

import { randomBytes } from "node:crypto";

import { db } from "@/platform/db/db";
import { inboxProfiles } from "@/features/reviews/inbox-store";
import type { InboxProfile } from "@/features/reviews/inbox";

import { dirPosts } from "./archive";
import { createDraft, TEXT_LIMIT, TITLE_LIMIT, type Agenda, type Post } from "./model";
import { readPublications } from "./published";
import { changeAccountScheduleWith, readAccountSchedule } from "./schedule";
import { checkWhen } from "./schedule-rules";
import { googleConnected, schedulePost, type ScheduleProblem, type ScheduleRequest } from "./scheduler";
import { isClockTime, isTimeZone, zonedInstant } from "./time-zone";

import { PROFILES_PER_POST } from "./limits";

export { PROFILES_PER_POST };

export type ProfileTarget = { profileId: string; title?: string | null; text?: string | null };

export type ProfileSchedule = { profileId: string; postId: string; ok: boolean; erro: ScheduleProblem | null };

export type MultiProblem = ScheduleProblem | "perfil" | "muitos";

export type MultiOutcome = { ok: true; results: ProfileSchedule[] } | { ok: false; erro: MultiProblem };

export type MultiDeps = {
  connected: (accountId: string) => Promise<boolean>;
  profiles: (accountId: string, allowed: readonly string[] | null) => Promise<InboxProfile[]>;
  newId: () => string;
};

export const realMultiDeps = (): MultiDeps => ({ connected: googleConnected, profiles: inboxProfiles, newId: () => `p${randomBytes(6).toString("hex")}` });

export async function postTargets(accountId: string, allowed: readonly string[] | null): Promise<InboxProfile[]> {
  const [profiles, connection] = await Promise.all([
    inboxProfiles(accountId, allowed),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { externalAccountId: true } }),
  ]);
  const index = profiles.findIndex((profile) => profile.location === connection?.externalAccountId);
  return index > 0 ? [profiles[index]!, ...profiles.filter((_, position) => position !== index)] : profiles;
}

function cleanTargets(targets: readonly ProfileTarget[]): ProfileTarget[] {
  const seen = new Map<string, ProfileTarget>();
  for (const target of targets) if (typeof target.profileId === "string" && target.profileId && !seen.has(target.profileId)) seen.set(target.profileId, target);
  return [...seen.values()];
}

function override(value: string | null | undefined, fallback: string, limit: number): string | null {
  const clean = typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
  if (!clean) return fallback;
  return clean.length > limit ? null : clean;
}

function withTarget(post: Post, target: ProfileTarget): { ok: true; post: Post } | { ok: false; erro: ScheduleProblem } {
  const title = override(target.title, post.titulo, TITLE_LIMIT);
  const text = override(target.text, post.texto, TEXT_LIMIT);
  if (title === null) return { ok: false, erro: "titulo" };
  if (text === null) return { ok: false, erro: "texto" };
  if (post.fase === "aprovado" && (title !== post.titulo || text !== post.texto)) return { ok: false, erro: "reabrirAntes" };
  return { ok: true, post: { ...post, titulo: title, texto: text, profileId: target.profileId } };
}

function copyFor(post: Post, target: ProfileTarget, id: string, day: string): { ok: true; post: Post } | { ok: false; erro: ScheduleProblem } {
  const title = override(target.title, post.titulo, TITLE_LIMIT);
  const text = override(target.text, post.texto, TEXT_LIMIT);
  if (title === null) return { ok: false, erro: "titulo" };
  if (text === null) return { ok: false, erro: "texto" };
  const created = createDraft({ id, tipo: post.tipo, titulo: title, texto: text, dia: day, cta: post.cta, profileId: target.profileId, ...(post.imageUrl ? { imageUrl: post.imageUrl } : {}) });
  return created.ok ? { ok: true, post: created.valor } : { ok: false, erro: created.erro };
}

export async function scheduleForProfiles(
  accountId: string,
  request: ScheduleRequest & { targets: readonly ProfileTarget[]; allowed?: readonly string[] | null },
  now: Date = new Date(),
  deps: MultiDeps = realMultiDeps(),
): Promise<MultiOutcome> {
  const targets = cleanTargets(request.targets);
  if (!targets.length) return { ok: false, erro: "perfil" };
  if (targets.length > PROFILES_PER_POST) return { ok: false, erro: "muitos" };
  if (!isClockTime(request.time)) return { ok: false, erro: "hora" };
  if (!(await deps.connected(accountId))) return { ok: false, erro: "google" };
  const known = new Set((await deps.profiles(accountId, request.allowed ?? null)).map((profile) => profile.id));
  if (targets.some((target) => !known.has(target.profileId))) return { ok: false, erro: "perfil" };
  const reading = await readAccountSchedule(accountId);
  if (!reading.ok) return reading;
  const source = reading.agenda.posts.find((post) => post.id === request.id);
  if (!source) return { ok: false, erro: "fora" };
  const timeZone = request.timeZone ?? reading.agenda.timeZone ?? "UTC";
  if (!isTimeZone(timeZone)) return { ok: false, erro: "fuso" };
  const day = request.day ?? source.dia;
  const publishAt = zonedInstant(day, request.time, timeZone);
  if (!publishAt) return { ok: false, erro: "hora" };
  const when = checkWhen(publishAt, now);
  if (when) return { ok: false, erro: when };
  const existing = await db.scheduledPost.findUnique({ where: { accountId_postId: { accountId, postId: source.id } }, select: { status: true } });
  if (existing?.status === "publishing") return { ok: false, erro: "ocupado" };
  const published = (await readPublications(dirPosts(), accountId))[source.id];
  if (existing?.status === "published" || (published && source.profileId !== targets[0]!.profileId)) return { ok: false, erro: "publicado" };
  let problem: ScheduleProblem | null = null;
  const ids: string[] = [];
  const stored = await changeAccountScheduleWith(accountId, (agenda: Agenda) => {
    const current = agenda.posts.find((post) => post.id === source.id);
    if (!current) {
      problem = "fora";
      return null;
    }
    const first = withTarget(current, targets[0]!);
    if (!first.ok) {
      problem = first.erro;
      return null;
    }
    const posts = agenda.posts.map((post) => (post.id === current.id ? first.post : post));
    const created: string[] = [current.id];
    for (const target of targets.slice(1)) {
      let id = deps.newId();
      while (posts.some((post) => post.id === id)) id = deps.newId();
      const copy = copyFor(first.post, target, id, day);
      if (!copy.ok) {
        problem = copy.erro;
        return null;
      }
      posts.push(copy.post);
      created.push(id);
    }
    ids.push(...created);
    return { ...agenda, posts };
  });
  if (!stored) return { ok: false, erro: problem ?? "ilegivel" };
  const results: ProfileSchedule[] = [];
  for (const [index, postId] of ids.entries()) {
    const done = await schedulePost(accountId, { id: postId, time: request.time, timeZone, day: request.day, language: request.language }, now, deps.connected);
    results.push({ profileId: targets[index]!.profileId, postId, ok: done.ok, erro: done.ok ? null : done.erro });
  }
  return { ok: true, results };
}
