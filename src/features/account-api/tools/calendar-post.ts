import "server-only";

import { z } from "zod";

import { dirPosts } from "@/features/posts/archive";
import type { Agenda, Command, Post, PostError } from "@/features/posts/model";
import { readPublications, type Publications } from "@/features/posts/published";
import { changeAccountSchedule, readAccountSchedule, type ScheduleFailure } from "@/features/posts/schedule";
import { MAX_ATTEMPTS, POST_STATUSES, statusOf, type ScheduleView } from "@/features/posts/schedule-rules";
import { readSchedules } from "@/features/posts/scheduler";
import { PROFILES_PER_POST } from "@/features/posts/multi-profile";

import { fail, isoDate } from "@/features/account-api/shared";

export const KINDS = { update: "novidade", offer: "oferta", event: "evento" } as const;
export type KindName = keyof typeof KINDS;
export const KIND_NAMES = Object.keys(KINDS) as [KindName, ...KindName[]];
const KIND_NAME = Object.fromEntries(Object.entries(KINDS).map(([name, kind]) => [kind, name])) as Record<Post["tipo"], KindName>;

export const CTAS = { none: "nenhum", call: "ligar", learn_more: "saber_mais", book: "reservar", order: "pedir" } as const;
export type CtaName = keyof typeof CTAS;
export const CTA_NAMES = Object.keys(CTAS) as [CtaName, ...CtaName[]];
const CTA_NAME = Object.fromEntries(Object.entries(CTAS).map(([name, kind]) => [kind, name])) as Record<Post["cta"]["tipo"], CtaName>;

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Calendar day, YYYY-MM-DD.");
export const postId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/).describe("Post id from list_posts.");
export const profileIds = z.array(z.string().min(1).max(64)).min(1).max(PROFILES_PER_POST);

export const post = z.object({
  id: z.string().describe("Pass it to publish_google_post as post_id once the post is approved."),
  kind: z.enum(KIND_NAMES),
  title: z.string(),
  text: z.string(),
  day,
  cta: z.object({ kind: z.enum(CTA_NAMES), url: z.string().nullable() }),
  imageUrl: z.string().nullable().describe("https address of the photo sent with the post. null when the post has no photo."),
  phase: z.enum(["draft", "approved"]),
  approvedAt: isoDate.nullable(),
  published: z.boolean().describe("true when this post was sent to Google, by publish_google_post or by its schedule."),
  publishedAt: isoDate.nullable(),
  googlePostName: z.string().nullable().describe("Name of the post on Google, as list_google_posts returns it."),
  status: z.enum(POST_STATUSES).describe("draft, approved (not scheduled), scheduled (waits for its time), published, failed (the schedule gave up; see schedule.error) or paused (the business of the post is missing, off or not linked to Google; see schedule.error, then schedule_post with profile_ids)."),
  schedule: z
    .object({
      publishAt: isoDate.describe("When the post goes to Google, UTC."),
      day: day,
      time: z.string().describe("Local time, HH:MM, in timeZone."),
      timeZone: z.string().describe("IANA time zone of day and time."),
      attempts: z.number().describe(`Publish attempts so far. The scheduler tries up to ${MAX_ATTEMPTS} times when Google does not answer.`),
      nextAttemptAt: isoDate.nullable().describe("Next try, UTC, while the status is scheduled."),
      error: z.object({ code: z.string(), text: z.string().nullable().describe("Google's own message, when Google sent one.") }).nullable(),
    })
    .nullable()
    .describe("The automatic publication of this post. null when it is not scheduled."),
});

function scheduleOut(schedule: ScheduleView | null) {
  if (!schedule) return null;
  return {
    publishAt: schedule.publishAt,
    day: schedule.localDay,
    time: schedule.localTime,
    timeZone: schedule.timeZone,
    attempts: schedule.attempts,
    nextAttemptAt: schedule.state === "scheduled" ? schedule.nextAttemptAt : null,
    error: schedule.errorCode ? { code: schedule.errorCode, text: schedule.errorText } : null,
  };
}

function view(item: Post, publications: Publications, schedules: Record<string, ScheduleView> = {}) {
  const publication = publications[item.id] ?? null;
  const schedule = schedules[item.id] ?? null;
  return {
    id: item.id,
    kind: KIND_NAME[item.tipo],
    title: item.titulo,
    text: item.texto,
    day: item.dia,
    cta: { kind: CTA_NAME[item.cta.tipo], url: "url" in item.cta ? item.cta.url : null },
    imageUrl: item.imageUrl ?? null,
    phase: item.fase === "aprovado" ? ("approved" as const) : ("draft" as const),
    approvedAt: item.fase === "aprovado" ? item.aprovadoEm : null,
    published: publication !== null,
    publishedAt: publication?.at ?? null,
    googlePostName: publication?.googleName ?? null,
    status: statusOf(item, schedule, publication),
    schedule: item.fase === "aprovado" ? scheduleOut(schedule) : null,
  };
}

export async function viewsOf(accountId: string) {
  const [publications, schedules] = await Promise.all([readPublications(dirPosts(), accountId), readSchedules(accountId)]);
  return (item: Post) => view(item, publications, schedules);
}

export function agendaOf(result: { ok: true; agenda: Agenda } | PostError | ScheduleFailure): Agenda {
  if (result.ok) return result.agenda;
  return fail(result.erro === "ilegivel" || result.erro === "conta" ? result.erro : `post_${result.erro}`);
}

export async function findPost(accountId: string, id: string): Promise<Post> {
  const agenda = agendaOf(await readAccountSchedule(accountId));
  return agenda.posts.find((p) => p.id === id) ?? fail("post_fora");
}

export async function change(accountId: string, command: Command, id: string) {
  const agenda = agendaOf(await changeAccountSchedule(accountId, command));
  const changed = agenda.posts.find((p) => p.id === id);
  return changed ? (await viewsOf(accountId))(changed) : fail("post_fora");
}
