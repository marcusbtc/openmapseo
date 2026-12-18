import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { AI_DRAFT_ITEM, fillMonth, writePostDraft } from "@/features/posts/ai-drafts";
import { aiImagesOn, defaultImagePrompt, generatePostImage, POST_IMAGE_ITEM } from "@/features/posts/ai-image";
import { IMAGE_PROMPT_MAX } from "@/features/posts/image-prompt";
import { FILL_MONTH_MAX, TONES, TOPIC_MAX, WRITING_LANGUAGES, type Tone, type WritingLanguage } from "@/features/posts/ai-writer";
import { dirPosts } from "@/features/posts/archive";
import { googleInputOf } from "@/features/posts/google-input";
import { postsDoMes, type Agenda, type Command, type Post, type PostError } from "@/features/posts/model";
import { forgetPublication, readPublications, recordPublication, type Publications } from "@/features/posts/published";
import { changeAccountSchedule, readAccountSchedule, type ScheduleFailure } from "@/features/posts/schedule";
import { MAX_ATTEMPTS, POST_STATUSES, statusOf, type ScheduleView } from "@/features/posts/schedule-rules";
import { cancelSchedule, markPublishedNow, readSchedules, schedulePost as scheduleCalendarPost } from "@/features/posts/scheduler";
import { addDays, FALLBACK_TIME_ZONE, todayIn } from "@/features/posts/time-zone";
import { PROFILES_PER_POST, scheduleForProfiles } from "@/features/posts/multi-profile";
import { CTA_KINDS } from "@/platform/google-business/local-posts";
import { editState, preparePost, profileLocation, profilePhotos, publishPost } from "@/platform/google-business/posts";

import { defineAction, type AccountAction, type AccountContext } from "./action";
import { PRICE_NOTE, priceOf } from "./price-text";
import { AccountApiError } from "./failures";
import { requireKeyWriter } from "./owner";
import { checkGoogleProfile, CONNECTION_STATES, fail, flag, googleConnection, googleProfileId, idempotencyKey, isoDate, keyOf, language } from "./shared";

const KINDS = { update: "novidade", offer: "oferta", event: "evento" } as const;
type KindName = keyof typeof KINDS;
const KIND_NAMES = Object.keys(KINDS) as [KindName, ...KindName[]];
const KIND_NAME = Object.fromEntries(Object.entries(KINDS).map(([name, kind]) => [kind, name])) as Record<Post["tipo"], KindName>;

const CTAS = { none: "nenhum", call: "ligar", learn_more: "saber_mais", book: "reservar", order: "pedir" } as const;
type CtaName = keyof typeof CTAS;
const CTA_NAMES = Object.keys(CTAS) as [CtaName, ...CtaName[]];
const CTA_NAME = Object.fromEntries(Object.entries(CTAS).map(([name, kind]) => [kind, name])) as Record<Post["cta"]["tipo"], CtaName>;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Calendar day, YYYY-MM-DD.");
const postId = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/).describe("Post id from list_posts.");
const ctaKind = z.enum(CTA_NAMES).describe("Button under the post.");
const ctaUrl = z.string().url().max(300).describe("https address for learn_more, book and order.");
const imageUrl = z.string().url().max(2000).describe("https address of a photo for the post: one from list_profile_photos, or the url that upload_post_photo returns. Google fetches it when the post is published.");

const post = z.object({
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
  status: z.enum(POST_STATUSES).describe("draft, approved (not scheduled), scheduled (waits for its time), published or failed (the schedule gave up; see schedule.error)."),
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

async function viewsOf(accountId: string) {
  const [publications, schedules] = await Promise.all([readPublications(dirPosts(), accountId), readSchedules(accountId)]);
  return (item: Post) => view(item, publications, schedules);
}

function agendaOf(result: { ok: true; agenda: Agenda } | PostError | ScheduleFailure): Agenda {
  if (result.ok) return result.agenda;
  return fail(result.erro === "ilegivel" || result.erro === "conta" ? result.erro : `post_${result.erro}`);
}

async function findPost(accountId: string, id: string): Promise<Post> {
  const agenda = agendaOf(await readAccountSchedule(accountId));
  return agenda.posts.find((p) => p.id === id) ?? fail("post_fora");
}

async function change(accountId: string, command: Command, id: string) {
  const agenda = agendaOf(await changeAccountSchedule(accountId, command));
  const changed = agenda.posts.find((p) => p.id === id);
  return changed ? (await viewsOf(accountId))(changed) : fail("post_fora");
}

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
  description: "The post calendar of the account: drafts, approved, scheduled, published and failed posts with the day of each one and its schedule. schedule_post sends an approved post to Google at a set time; publish_google_post with post_id sends one now.",
  scope: "read",
  method: "GET",
  path: "/posts",
  input: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe("Only posts of this month, YYYY-MM."),
    status: z.enum(POST_STATUSES).optional().describe("Only posts with this status."),
  }),
  output: z.object({ posts: z.array(post), phone: z.string().describe("Number the Call button dials. Empty until set_post_phone sets it."), timeZone: z.string().nullable().describe("Time zone the calendar schedules in. null until a post is scheduled.") }),
  async run({ accountId }, args) {
    const [agenda, toView] = await Promise.all([readAccountSchedule(accountId).then(agendaOf), viewsOf(accountId)]);
    const posts = (typeof args.month === "string" ? postsDoMes(agenda.posts, args.month) : agenda.posts).map(toView);
    return { posts: typeof args.status === "string" ? posts.filter((item) => item.status === args.status) : posts, phone: agenda.telefone, timeZone: agenda.timeZone ?? null };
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
    idempotency_key: idempotencyKey,
  }),
  output: post,
  async run({ accountId }, args) {
    const id = typeof args.id === "string" ? args.id : `api-${randomBytes(6).toString("hex")}`;
    const cta = ctaOf(args) ?? { tipo: CTAS.none };
    return change(accountId, { tipo: "criar", id, postType: KINDS[args.kind as KindName], titulo: String(args.title), texto: String(args.text), dia: String(args.day), cta, ...(typeof args.image_url === "string" ? { imageUrl: args.image_url } : {}) }, id);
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

const profileIds = z.array(z.string().min(1).max(64)).min(1).max(PROFILES_PER_POST);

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
    profile_ids: profileIds.optional().describe(`Connected profiles from list_profiles to publish to, up to ${PROFILES_PER_POST}. Omit for the profile the post already has, or the main profile.`),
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
    };
    if (Array.isArray(args.profile_ids)) {
      const owner = await requireKeyWriter(context);
      const done = await scheduleForProfiles(accountId, { ...request, targets: (args.profile_ids as string[]).map((profileId) => ({ profileId })), allowed: owner?.profiles ?? null });
      if (!done.ok) return fail(done.erro === "ilegivel" || done.erro === "conta" ? done.erro : done.erro === "perfil" ? "sem_perfil" : `post_${done.erro}`);
      const item = await findPost(accountId, id);
      return { ...(await viewsOf(accountId))(item), copies: done.results.map((result) => ({ profileId: result.profileId, postId: result.postId, scheduled: result.ok, error: result.erro })) };
    }
    const done = await scheduleCalendarPost(accountId, request);
    if (!done.ok) return fail(done.erro === "ilegivel" || done.erro === "conta" ? done.erro : `post_${done.erro}`);
    return { ...(await viewsOf(accountId))(done.post), copies: [] };
  },
});

const cancelScheduledPost = defineAction({
  name: "cancel_scheduled_post",
  description: "Stop the automatic publication of a scheduled or failed post. The post stays approved in the calendar. Free. A post that is already on Google stays there.",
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

const writingLanguage = z.enum(WRITING_LANGUAGES).default("en").describe("Language the AI writes in.");
const tone = z.enum(TONES).default("friendly").describe("Tone of the text.");

const writePostDraftAction = defineAction({
  name: "write_post_draft",
  description: `Write a post draft with AI from a short topic and the business profile (name, category, city, services, website), and add it to the calendar as a draft. Costs ${priceOf(AI_DRAFT_ITEM)} (reviewDraft in get_credits). with_image also generates an image for the draft, ${priceOf(POST_IMAGE_ITEM)} more (postImage in get_credits), charged only when the image is made. ${PRICE_NOTE} A refused or failed draft is not charged. Nothing is sent to Google.`,
  scope: "run",
  method: "POST",
  path: "/posts/write",
  idempotency: "replay",
  input: z.object({
    topic: z.string().min(3).max(TOPIC_MAX).describe("What the post is about: a short topic or offer."),
    kind: z.enum(KIND_NAMES).default("update"),
    language: writingLanguage,
    tone,
    day: day.optional().describe("Calendar day for the draft, YYYY-MM-DD. Omit for tomorrow."),
    with_image: flag.describe("true to also generate an AI image for the draft, in the draft's language. Needs GEMINI_API_KEY on the server."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    post,
    creditsCharged: z.number().describe("Credits for the draft plus the image, when one was made."),
    imageError: z.string().nullable().describe("Why with_image made no image, as an error code such as image_blocked; the draft is kept and the image is not charged. null when no image was asked or it was made."),
  }),
  async run({ accountId }, args) {
    const kind = KINDS[args.kind as KindName];
    const withImage = args.with_image === true || args.with_image === "true";
    if (withImage && !aiImagesOn()) return fail("image_off");
    const agenda = agendaOf(await readAccountSchedule(accountId));
    const target = typeof args.day === "string" ? args.day : addDays(todayIn(agenda.timeZone ?? FALLBACK_TIME_ZONE), 1);
    const key = keyOf(args);
    const writing = args.language as WritingLanguage;
    const written = await writePostDraft(accountId, { topic: String(args.topic), kind, language: writing, tone: args.tone as Tone }, key);
    if (!written.ok) return fail(written.erro === "saldo" ? "saldo" : `post_${written.erro}`);
    const id = `ai-${randomBytes(6).toString("hex")}`;
    const created = await change(accountId, { tipo: "criar", id, postType: kind, titulo: written.draft.titulo, texto: written.draft.texto, dia: target, cta: written.draft.cta }, id);
    if (!withImage) return { post: created, creditsCharged: written.charged, imageError: null };
    const image = await generatePostImage(accountId, await defaultImagePrompt(accountId, writing, written.draft), `${key}:image`);
    if (!image.ok) return { post: created, creditsCharged: written.charged, imageError: `image_${image.erro}` };
    const withPhoto = await change(accountId, { tipo: "editar", id, imageUrl: image.url }, id);
    return { post: withPhoto, creditsCharged: written.charged + image.charged, imageError: null };
  },
});

const fillPostMonth = defineAction({
  name: "fill_post_month",
  description: `Write 1 to ${FILL_MONTH_MAX} post drafts with AI for the next weeks, on the weekdays you pick, and add them to the calendar as drafts. Days that already have a post are skipped. Costs ${priceOf(AI_DRAFT_ITEM)} per draft (reviewDraft in get_credits); drafts the AI could not write are not charged. with_image also generates an image for each draft, ${priceOf(POST_IMAGE_ITEM)} more per image (postImage in get_credits); images that fail are not charged. ${PRICE_NOTE} Nothing is sent to Google.`,
  scope: "run",
  method: "POST",
  path: "/posts/fill-month",
  idempotency: "replay",
  input: z.object({
    count: z.coerce.number().int().min(1).max(FILL_MONTH_MAX).describe("Number of drafts."),
    weekdays: z.array(z.enum(WEEKDAYS)).min(1).max(7).describe("Weekdays to post on."),
    notes: z.string().max(TOPIC_MAX).optional().describe("Topics, offers or dates the AI should mention."),
    kind: z.enum(KIND_NAMES).default("update"),
    language: writingLanguage,
    tone,
    start_day: day.optional().describe("First day that can get a draft, YYYY-MM-DD. Omit for tomorrow."),
    with_image: flag.describe("true to also generate an AI image for each draft. Needs GEMINI_API_KEY on the server; the whole price of drafts and images must be in the balance."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    posts: z.array(post),
    creditsCharged: z.number(),
    failed: z.number().describe("Drafts the AI could not write. They were not charged."),
    imagesFailed: z.number().describe("Drafts left without an image because the image failed. Those images were not charged. 0 without with_image."),
  }),
  async run({ accountId }, args) {
    const agenda = agendaOf(await readAccountSchedule(accountId));
    const weekdays = (args.weekdays as string[]).map((name) => WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number]));
    const done = await fillMonth(
      accountId,
      {
        count: Number(args.count),
        weekdays,
        topic: typeof args.notes === "string" ? args.notes : "",
        kind: KINDS[args.kind as KindName],
        language: args.language as WritingLanguage,
        tone: args.tone as Tone,
        start: typeof args.start_day === "string" ? args.start_day : undefined,
        timeZone: agenda.timeZone ?? FALLBACK_TIME_ZONE,
        withImage: args.with_image === true || args.with_image === "true",
      },
      keyOf(args),
    );
    if (!done.ok) return fail(done.erro === "saldo" ? "saldo" : `post_${done.erro}`);
    const toView = await viewsOf(accountId);
    return { posts: done.created.map(toView), creditsCharged: done.charged, failed: done.failed, imagesFailed: done.imagesFailed };
  },
});

const generatePostImageTool = defineAction({
  name: "generate_post_image",
  description: `Generate a photo-realistic image for a post with AI and store it like an uploaded photo. Send prompt, or post_id or text to build the prompt from the post and the business in language; with post_id the image is attached to that draft unless attach is false. Prompts asking for real people, other brands or logos, or text are refused before any charge. Costs ${priceOf(POST_IMAGE_ITEM)} per image (postImage in get_credits); a blocked or failed image is not charged. ${PRICE_NOTE} Needs GEMINI_API_KEY.`,
  scope: "run",
  method: "POST",
  path: "/posts/images",
  idempotency: "replay",
  input: z.object({
    prompt: z.string().max(IMAGE_PROMPT_MAX).optional().describe("What the image shows. Leave it out to build it from post_id or text."),
    post_id: postId.optional().describe("Calendar post to draw from and attach the image to."),
    text: z.string().max(1500).optional().describe("Post text to draw from when there is no post_id."),
    language: writingLanguage.describe("Language of the prompt the app writes from post_id or text."),
    attach: flag.describe("false to only return the image without attaching it to post_id. Default true."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    imageId: z.string().describe("Id of the stored image."),
    url: z.string().describe("Public https address of the image. Pass it as image_url to update_post_draft or create_post_draft."),
    prompt: z.string().describe("The prompt the image was made from."),
    creditsCharged: z.number(),
    post: post.nullable().describe("The post with its new image, when post_id was sent and attach was not false. null otherwise."),
  }),
  async run({ accountId }, args) {
    const target = typeof args.post_id === "string" ? await findPost(accountId, args.post_id) : null;
    const attach = target !== null && args.attach !== false && args.attach !== "false";
    if (attach && target.fase !== "rascunho") return fail("post_reabrirAntes");
    const writing = args.language as WritingLanguage;
    const given = typeof args.prompt === "string" && args.prompt.trim() ? args.prompt : null;
    const source = target ?? (typeof args.text === "string" && args.text.trim() ? { titulo: "", texto: args.text } : null);
    if (!given && !source) return fail("image_source");
    const prompt = given ?? (await defaultImagePrompt(accountId, writing, source!));
    const image = await generatePostImage(accountId, prompt, keyOf(args));
    if (!image.ok) return fail(image.erro === "saldo" ? "saldo" : `image_${image.erro}`);
    const changed = attach ? await change(accountId, { tipo: "editar", id: target.id, imageUrl: image.url }, target.id) : null;
    return { imageId: image.imageId, url: image.url, prompt: image.prompt, creditsCharged: image.charged, post: changed };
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

const listGooglePosts = defineAction({
  name: "list_google_posts",
  description: "The posts that are live on the connected Google Business listing, read from Google. Needs Google Business connected.",
  scope: "read",
  method: "GET",
  path: "/google-posts",
  input: z.object({ language, profile_id: googleProfileId }),
  output: z.object({
    connection: z.enum(CONNECTION_STATES),
    location: z.string().nullable().describe("Name of the connected Google business."),
    posts: z.array(
      z.object({
        name: z.string().describe("Pass it to publish_google_post as post_name to edit the post."),
        kind: z.string().describe("Google topic type, for example STANDARD, EVENT or OFFER."),
        editable: z.boolean(),
        state: z.string().nullable().describe("Google state, for example LIVE or REJECTED."),
        createdAt: z.string().nullable(),
        link: z.string().nullable(),
        text: z.string(),
        cta: z.enum(CTA_KINDS).nullable().describe("Button under the post. null when it has none."),
        ctaUrl: z.string().nullable(),
        imageUrl: z.string().nullable(),
      }),
    ),
  }),
  async run({ accountId }, args) {
    await checkGoogleProfile(accountId, args);
    const state = await editState(accountId, String(args.language));
    const connection = googleConnection(state);
    if (state.tipo !== "conectado") return { connection, location: "local" in state ? state.local : null, posts: [] };
    return {
      connection,
      location: state.local,
      posts: state.postagens.map((p) => ({ name: p.name, kind: p.tipo, editable: p.editavel, state: p.estado, createdAt: p.criadaEm, link: p.link, text: p.texto, cta: p.cta, ctaUrl: p.ctaUrl, imageUrl: p.imagem })),
    };
  },
});

async function calendarInput(accountId: string, id: string, args: Record<string, unknown>): Promise<{ input: ReturnType<typeof googleInputOf>; target: string }> {
  if (args.text !== undefined || args.cta !== undefined || args.cta_url !== undefined) {
    throw new AccountApiError(400, "invalid_params", "post_id: send either post_id or text, cta and cta_url. The calendar post already has its text and button.");
  }
  const item = await findPost(accountId, id);
  if (item.fase !== "aprovado") return fail("post_aprovarAntes");
  const publication = (await readPublications(dirPosts(), accountId))[id];
  const target = typeof args.post_name === "string" ? args.post_name : (publication?.googleName ?? "novo");
  return { input: googleInputOf(item, args.image_url), target };
}

const publishGooglePost = defineAction({
  name: "publish_google_post",
  description:
    "Publish a post on the connected Google Business listing, or replace the text of one that is already there. Send post_id to publish an approved post of the calendar (its text and button go out and the calendar marks it as published), or send text for a post that is not in the calendar. This changes what the public sees on Google, so confirm must be true. Send idempotency_key so a retry does not post twice. Needs Google Business connected.",
  scope: "run",
  method: "POST",
  path: "/google-posts",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    post_id: postId.optional().describe("Id of an approved calendar post from list_posts. Do not send text, cta or cta_url with it."),
    text: z.string().min(1).max(1500).optional().describe("Post text. Required unless post_id is sent."),
    cta: z.enum(CTA_KINDS).optional().describe("Button under the post."),
    cta_url: z.string().url().max(2000).optional().describe("https address for every cta except CALL."),
    image_url: z.string().url().max(2000).optional().describe("https address of a photo."),
    post_name: z.string().max(200).optional().describe("name of a post from list_google_posts to edit it. Omit to create a new post."),
    language,
    confirm: z.literal(true).describe("Must be true. The post goes public on Google."),
    profile_id: googleProfileId,
    profile_ids: profileIds.optional().describe(`Instead of profile_id: publish the same text as a new post on each of these connected profiles, up to ${PROFILES_PER_POST}. Not with post_id or post_name.`),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    name: z.string().describe("Name of the post on Google. With profile_ids, the first published one."),
    state: z.string().nullable().describe("Google state, for example LIVE or PROCESSING."),
    link: z.string().nullable(),
    text: z.string(),
    postId: z.string().nullable().describe("The calendar post that was published, when post_id was sent."),
    profiles: z
      .array(z.object({ profileId: z.string(), published: z.boolean(), name: z.string().nullable(), error: z.object({ code: z.string(), message: z.string().nullable() }).nullable() }))
      .describe("One entry per profile in profile_ids. Empty without profile_ids."),
  }),
  async run(context, args) {
    const { accountId } = context;
    if (Array.isArray(args.profile_ids)) return publishToProfiles(context, args);
    await checkGoogleProfile(accountId, args);
    const calendarId = typeof args.post_id === "string" ? args.post_id : null;
    if (calendarId === null && typeof args.text !== "string") throw new AccountApiError(400, "invalid_params", "text: send text or post_id.");
    const { input, target } = calendarId
      ? await calendarInput(accountId, calendarId, args)
      : { input: { texto: args.text, cta: args.cta ?? "none", ctaUrl: args.cta_url, imagem: args.image_url }, target: typeof args.post_name === "string" ? args.post_name : "novo" };
    const preview = preparePost(accountId, target, input);
    if (!preview.ok) return fail(preview.erro);
    const done = await publishPost(accountId, String(args.language), { alvo: target, input, assinatura: preview.assinatura, confirmed: args.confirm });
    if (!done.ok) return fail(done.erro === "confirmar" || isDraftError(done.erro) ? done.erro : `g_${done.erro}`);
    if (calendarId) {
      const at = new Date();
      await recordPublication(dirPosts(), accountId, calendarId, { at: at.toISOString(), googleName: done.post.name });
      await markPublishedNow(accountId, calendarId, done.post.name, at);
    }
    return { name: done.post.name, state: done.post.estado, link: done.post.link, text: done.post.texto, postId: calendarId, profiles: [] };
  },
});

async function publishToProfiles(context: AccountContext, args: Record<string, unknown>) {
  const { accountId } = context;
  if (typeof args.post_id === "string" || typeof args.post_name === "string" || typeof args.profile_id === "string") {
    throw new AccountApiError(400, "invalid_params", "profile_ids: send text, cta and cta_url without post_id, post_name or profile_id.");
  }
  if (typeof args.text !== "string") throw new AccountApiError(400, "invalid_params", "text: send text with profile_ids.");
  const owner = await requireKeyWriter(context);
  const input = { texto: args.text, cta: args.cta ?? "none", ctaUrl: args.cta_url, imagem: args.image_url };
  const preview = preparePost(accountId, "novo", input);
  if (!preview.ok) return fail(preview.erro);
  const ids = [...new Set(args.profile_ids as string[])];
  const locations = await Promise.all(ids.map(async (profileId) => ({ profileId, location: owner && owner.profiles && !owner.profiles.includes(profileId) ? null : await profileLocation(accountId, profileId) })));
  if (locations.some((item) => !item.location)) return fail("sem_perfil");
  const profiles: Array<{ profileId: string; published: boolean; name: string | null; error: { code: string; message: string | null } | null }> = [];
  let first: { name: string; estado: string | null; link: string | null; texto: string } | null = null;
  for (const item of locations) {
    const done = await publishPost(accountId, String(args.language), { alvo: "novo", input, assinatura: preview.assinatura, confirmed: args.confirm }, item.location);
    if (done.ok) {
      first ??= done.post;
      profiles.push({ profileId: item.profileId, published: true, name: done.post.name, error: null });
    } else {
      profiles.push({ profileId: item.profileId, published: false, name: null, error: { code: done.erro, message: done.detalhe ?? null } });
    }
  }
  if (!first) {
    const code = profiles[0]?.error?.code ?? "indisponivel";
    return fail(code === "confirmar" || isDraftError(code) ? code : `g_${code}`);
  }
  return { name: first.name, state: first.estado, link: first.link, text: first.texto, postId: null, profiles };
}

function isDraftError(code: string): boolean {
  return ["texto_vazio", "texto_longo", "cta_invalido", "cta_url", "imagem_url"].includes(code);
}

const listProfilePhotos = defineAction({
  name: "list_profile_photos",
  description: "The photos on the connected Google Business Profile, read from Google, to use as image_url of a calendar post. Free. Needs Google Business connected.",
  scope: "read",
  method: "GET",
  path: "/profile-photos",
  input: z.object({ profile_id: googleProfileId }),
  output: z.object({
    connected: z.boolean().describe("false when Google Business Profile is not connected or the connection dropped; photos is then empty."),
    photos: z.array(z.object({ url: z.string().describe("Pass it as image_url."), thumbnailUrl: z.string(), category: z.string().nullable().describe("Google photo category, for example EXTERIOR or LOGO.") })),
  }),
  async run({ accountId }, args) {
    await checkGoogleProfile(accountId, args);
    const location = typeof args.profile_id === "string" ? await profileLocation(accountId, args.profile_id) : null;
    const result = await profilePhotos(accountId, location);
    if (!result.ok && (result.erro === "desconectado" || result.erro === "caiu")) return { connected: false, photos: [] };
    if (!result.ok) return fail(`g_${result.erro}`);
    return { connected: true, photos: result.photos.map((photo) => ({ url: photo.url, thumbnailUrl: photo.thumbnailUrl, category: photo.category })) };
  },
});

export const POST_ACTIONS: AccountAction[] = [
  listPosts,
  getPost,
  createPostDraft,
  writePostDraftAction,
  fillPostMonth,
  generatePostImageTool,
  updatePostDraft,
  schedulePost,
  cancelScheduledPost,
  approvePost,
  reopenPost,
  deletePost,
  listGooglePosts,
  publishGooglePost,
  listProfilePhotos,
];
