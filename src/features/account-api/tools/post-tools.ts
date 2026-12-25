import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { dirPosts } from "@/features/posts/archive";
import { postsDoMes } from "@/features/posts/model";
import { forgetPublication } from "@/features/posts/published";
import { changeAccountSchedule, readAccountSchedule } from "@/features/posts/scheduling/schedule";
import { MAX_ATTEMPTS, POST_STATUSES } from "@/features/posts/schedule-rules";
import { cancelSchedule, schedulePost as scheduleCalendarPost } from "@/features/posts/scheduling/scheduler";
import { PROFILES_PER_POST, scheduleForProfiles } from "@/features/posts/scheduling/multi-profile";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { keyOwner } from "@/features/account-api/owner";
import { fail, idempotencyKey, language, profileIdOf } from "@/features/account-api/shared";
import { agendaOf, change, CTA_NAMES, type CtaName, CTAS, day, findPost, KIND_NAMES, type KindName, KINDS, post, postId, profileIds, viewsOf } from "./calendar-post";
import { POST_AI_ACTIONS } from "./post-ai-tools";

const ctaKind = z.enum(CTA_NAMES).describe("Button under the post.");
const ctaUrl = z.string().url().max(300).describe("https address for learn_more, book and order.");
const imageUrl = z.string().url().max(2000).describe("https address of a photo for the post: one from list_profile_photos, or the url that upload_post_photo returns. Google fetches it when the post is published.");

function ctaOf(args: Record<string, unknown>): { tipo: string; url?: string } | undefined {
  if (typeof args.cta_kind !== "string") {
    if (typeof args.cta_url === "string") throw new AccountApiError(400, "invalid_params", "cta_url: send cta_kind together with cta_url.");
    return undefined;
  }
  const kind = CTAS[args.cta_kind as CtaName];
  return typeof args.cta_url === "string" ? { tipo: kind, url: args.cta_url } : { tipo: kind };
}

const listPosts = defineAction({
  name: "list_posts",
  description: "The post calendar of the account: drafts, approved, scheduled, published, failed and paused posts with the day of each one and its schedule. schedule_post sends an approved post to Google at a set time; publish_google_post with post_id sends one now.",
  scope: "read",
  method: "GET",
  path: "/posts",
  input: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe("Only posts of this month, YYYY-MM."),
    status: z.enum(POST_STATUSES).optional().describe("Only posts with this status."),
  }),
  output: z.object({ posts: z.array(post), timeZone: z.string().nullable().describe("Time zone the calendar schedules in. null until a post is scheduled.") }),
  async run({ accountId }, args) {
    const [agenda, toView] = await Promise.all([readAccountSchedule(accountId).then(agendaOf), viewsOf(accountId)]);
    const posts = (typeof args.month === "string" ? postsDoMes(agenda.posts, args.month) : agenda.posts).map(toView);
    return { posts: typeof args.status === "string" ? posts.filter((item) => item.status === args.status) : posts, timeZone: agenda.timeZone ?? null };
  },
});

const getPost = defineAction({
  name: "get_post",
  description: "One post of the calendar with its status, its schedule and whether it was published on Google.",
  scope: "read",
  method: "GET",
  path: "/posts/{id}",
  input: z.object({ id: postId }),
  output: post,
  async run({ accountId }, args) {
    return (await viewsOf(accountId))(await findPost(accountId, String(args.id)));
  },
});

const createPostDraft = defineAction({
  name: "create_post_draft",
  description: "Add a post draft to the calendar on a given day. Free. Nothing is sent to Google.",
  scope: "write",
  method: "POST",
  path: "/posts",
  idempotency: "replay",
  input: z.object({
    kind: z.enum(KIND_NAMES).default("update"),
    title: z.string().min(1).max(58),
    text: z.string().min(1).max(1500),
    day,
    cta_kind: ctaKind.default("none"),
    cta_url: ctaUrl.optional(),
    image_url: imageUrl.optional(),
    id: postId.optional().describe("Your own id for the post. Omit to get one."),
    profile_id: z.string().min(1).max(64).optional().describe("Profile the post is for, from list_profiles. Omit to choose it when you schedule or publish."),
    idempotency_key: idempotencyKey,
  }),
  output: post,
  async run({ accountId }, args) {
    const id = typeof args.id === "string" ? args.id : `api-${randomBytes(6).toString("hex")}`;
    const cta = ctaOf(args) ?? { tipo: CTAS.none };
    const profileId = await profileIdOf(accountId, args);
    return change(accountId, { tipo: "criar", id, ...(profileId ? { profileId } : {}), postType: KINDS[args.kind as KindName], titulo: String(args.title), texto: String(args.text), dia: String(args.day), cta, ...(typeof args.image_url === "string" ? { imageUrl: args.image_url } : {}) }, id);
  },
});

const updatePostDraft = defineAction({
  name: "update_post_draft",
  description: "Change a post draft: kind, title, text, day, button or photo. Only the fields sent change; image_url null removes the photo. Free. An approved post answers 409 wrong_phase: call reopen_post first.",
  scope: "write",
  method: "POST",
  path: "/posts/{id}",
  input: z.object({
    id: postId,
    kind: z.enum(KIND_NAMES).optional(),
    title: z.string().min(1).max(58).optional(),
    text: z.string().min(1).max(1500).optional(),
    day: day.optional(),
    cta_kind: ctaKind.optional(),
    cta_url: ctaUrl.optional().describe("https address for learn_more, book and order. Send cta_kind with it."),
    image_url: imageUrl.nullable().optional(),
  }),
  output: post,
  async run({ accountId }, args) {
    const id = String(args.id);
    const cta = ctaOf(args);
    const edit = {
      ...(typeof args.kind === "string" ? { postType: KINDS[args.kind as KindName] } : {}),
      ...(typeof args.title === "string" ? { titulo: args.title } : {}),
      ...(typeof args.text === "string" ? { texto: args.text } : {}),
      ...(typeof args.day === "string" ? { dia: args.day } : {}),
      ...(cta ? { cta } : {}),
      ...(args.image_url !== undefined ? { imageUrl: typeof args.image_url === "string" ? args.image_url : null } : {}),
    };
    if (Object.keys(edit).length === 0) throw new AccountApiError(400, "invalid_params", "Send at least one of kind, title, text, day, cta_kind, image_url.");
    return change(accountId, { tipo: "editar", id, ...edit }, id);
  },
});

const timeZoneArg = z.string().min(1).max(64).optional().describe("IANA time zone of day and time, for example America/Sao_Paulo. Omit to use the calendar's time zone (list_posts timeZone), or America/Sao_Paulo when the calendar has none.");

const schedulePost = defineAction({
  name: "schedule_post",
  description: `Schedule a calendar post to go to the connected Google Business Profile at a local day and time. A draft is approved by this call. To move a post that is already scheduled and still waiting, call it again with the new day and time. Send profile_ids to publish it to several connected profiles: the post goes to the first one and a copy is scheduled for each other one, one scheduled post per profile. The scheduler publishes each once, retries up to ${MAX_ATTEMPTS} times when Google does not answer, then marks it failed and sends an alert. Publishing is free. It goes out only while Google stays connected.`,
  scope: "run",
  method: "POST",
  path: "/posts/{id}/schedule",
  input: z.object({
    id: postId,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("Local time, HH:MM, 24 hours."),
    day: day.optional().describe("Calendar day, YYYY-MM-DD. Omit to keep the post's day. A draft, or a post whose schedule is still waiting, can change day; any other approved post needs reopen_post first."),
    time_zone: timeZoneArg,
    profile_ids: profileIds.optional().describe(`Connected profiles from list_profiles to publish to, up to ${PROFILES_PER_POST}. Omit for the profile the post already has, or the only connected profile of the account. A post whose business is gone, off or unlinked is paused and not sent; send this to pick one.`),
    language,
  }),
  output: post.extend({ copies: z.array(z.object({ profileId: z.string(), postId: z.string(), scheduled: z.boolean(), error: z.string().nullable() })).describe("One entry per profile in profile_ids, the first is this post. Empty without profile_ids.") }),
  async run(context, args) {
    const { accountId } = context;
    const id = String(args.id);
    const request = {
      id,
      time: String(args.time),
      day: typeof args.day === "string" ? args.day : undefined,
      timeZone: typeof args.time_zone === "string" ? args.time_zone : undefined,
      language: String(args.language),
      allowed: (await keyOwner(context))?.profiles ?? null,
    };
    if (Array.isArray(args.profile_ids)) {
      const done = await scheduleForProfiles(accountId, { ...request, targets: (args.profile_ids as string[]).map((profileId) => ({ profileId })) });
      if (!done.ok) return fail(done.erro === "ilegivel" || done.erro === "conta" ? done.erro : done.erro === "perfil" ? "sem_perfil" : `post_${done.erro}`);
      const item = await findPost(accountId, id);
      return { ...(await viewsOf(accountId))(item), copies: done.results.map((result) => ({ profileId: result.profileId, postId: result.postId, scheduled: result.ok, error: result.erro })) };
    }
    const done = await scheduleCalendarPost(accountId, request);
    if (!done.ok) return fail(done.erro === "ilegivel" || done.erro === "conta" ? done.erro : done.erro === "perfil" ? "sem_perfil" : `post_${done.erro}`);
    return { ...(await viewsOf(accountId))(done.post), copies: [] };
  },
});

const cancelScheduledPost = defineAction({
  name: "cancel_scheduled_post",
  description: "Stop the automatic publication of a scheduled, failed or paused post. The post stays approved in the calendar. Free. A post that is already on Google stays there.",
  scope: "write",
  method: "POST",
  path: "/posts/{id}/cancel-schedule",
  input: z.object({ id: postId }),
  output: post,
  async run({ accountId }, args) {
    const id = String(args.id);
    const item = await findPost(accountId, id);
    const done = await cancelSchedule(accountId, id);
    if (!done.ok) return fail(done.erro === "fora" ? "post_sem_agendamento" : "post_ocupado");
    return (await viewsOf(accountId))(item);
  },
});

const approvePost = defineAction({
  name: "approve_post",
  description: "Approve a post draft of the calendar. Free. Approving an approved post changes nothing.",
  scope: "write",
  method: "POST",
  path: "/posts/{id}/approve",
  input: z.object({ id: postId }),
  output: post,
  async run({ accountId }, args) {
    return change(accountId, { tipo: "aprovar", id: String(args.id), agora: new Date().toISOString() }, String(args.id));
  },
});

const reopenPost = defineAction({
  name: "reopen_post",
  description: "Take an approved post back to draft so it can be changed or moved. This also stops its schedule. Free. Reopening a draft changes nothing. A post that is already on Google stays there.",
  scope: "write",
  method: "POST",
  path: "/posts/{id}/reopen",
  input: z.object({ id: postId }),
  output: post,
  async run({ accountId }, args) {
    return change(accountId, { tipo: "reabrir", id: String(args.id) }, String(args.id));
  },
});

const deletePost = defineAction({
  name: "delete_post",
  description: "Remove a post from the calendar, draft or approved, and stop its schedule. Free. A post that is already on Google stays there.",
  scope: "write",
  method: "POST",
  path: "/posts/{id}/delete",
  destructive: true,
  input: z.object({ id: postId }),
  output: z.object({ deleted: z.literal(true), remaining: z.number().describe("Posts left in the calendar.") }),
  async run({ accountId }, args) {
    const id = String(args.id);
    await findPost(accountId, id);
    const agenda = agendaOf(await changeAccountSchedule(accountId, { tipo: "apagar", id }));
    await forgetPublication(dirPosts(), accountId, id);
    return { deleted: true as const, remaining: agenda.posts.length };
  },
});

export const POST_ACTIONS: AccountAction[] = [
  listPosts,
  getPost,
  createPostDraft,
  ...POST_AI_ACTIONS,
  updatePostDraft,
  schedulePost,
  cancelScheduledPost,
  approvePost,
  reopenPost,
  deletePost,
];
