import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { mainBusinessId } from "@/features/businesses/main-id";
import { AI_DRAFT_ITEM, fillMonth, paidPostDraft } from "@/features/posts/writing/ai-drafts";
import { aiImagesOn, defaultImagePrompt, paidPostImage, POST_IMAGE_ITEM } from "@/features/posts/images/ai-image";
import { IMAGE_PROMPT_MAX } from "@/features/posts/images/image-prompt";
import { IMAGE_RECIPES, IMAGE_REFERENCES_MAX, type ImageRecipe } from "@/features/posts/images/image-recipes";
import { FILL_MONTH_MAX, TONES, TOPIC_MAX, WRITING_LANGUAGES, type Tone, type WritingLanguage } from "@/features/posts/ai-writer";
import { readAccountSchedule } from "@/features/posts/scheduling/schedule";
import { addDays, FALLBACK_TIME_ZONE, todayIn } from "@/features/posts/scheduling/time-zone";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { fail, flag, idempotencyKey, keyOf } from "@/features/account-api/shared";
import { scheduleOrFail, change, day, findPost, KIND_NAMES, type KindName, KINDS, post, postId, viewsOf } from "./calendar-post";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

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
    with_image: flag.describe("true to also generate an AI image for the draft, in the draft's language. Needs a Gemini key on the server."),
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
    if (withImage && !(await aiImagesOn())) return fail("image_off");
    const schedule = scheduleOrFail(await readAccountSchedule(accountId));
    const target = typeof args.day === "string" ? args.day : addDays(todayIn(schedule.timeZone ?? FALLBACK_TIME_ZONE), 1);
    const key = keyOf(args);
    const writing = args.language as WritingLanguage;
    const business = await mainBusinessId(accountId);
    const id = `ai-${randomBytes(6).toString("hex")}`;
    const written = await paidPostDraft(accountId, business, { topic: String(args.topic), kind, language: writing, tone: args.tone as Tone }, key, async ({ draft, charged }) => {
      const { titulo: title, texto: text, cta } = draft;
      return { ok: true as const, draft, charged, post: await change(accountId, { tipo: "criar", id, postType: kind, titulo: title, texto: text, dia: target, cta }, id) };
    });
    if (!written.ok) return fail(written.error === "saldo" ? "saldo" : `post_${written.error}`);
    if (!withImage) return { post: written.post, creditsCharged: written.charged, imageError: null };
    const prompt = await defaultImagePrompt(accountId, business, writing, written.draft);
    const image = await paidPostImage(accountId, business, { prompt }, `${key}:image`, async ({ url, charged }) => ({ ok: true as const, charged, post: await change(accountId, { tipo: "editar", id, imageUrl: url }, id) }));
    if (!image.ok) return { post: written.post, creditsCharged: written.charged, imageError: `image_${image.error}` };
    return { post: image.post, creditsCharged: written.charged + image.charged, imageError: null };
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
    with_image: flag.describe("true to also generate an AI image for each draft. Needs a Gemini key on the server; the whole price of drafts and images must be in the balance."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    posts: z.array(post),
    creditsCharged: z.number(),
    failed: z.number().describe("Drafts the AI could not write. They were not charged."),
    imagesFailed: z.number().describe("Drafts left without an image because the image failed. Those images were not charged. 0 without with_image."),
  }),
  async run({ accountId }, args) {
    const schedule = scheduleOrFail(await readAccountSchedule(accountId));
    const weekdays = (args.weekdays as string[]).map((name) => WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number]));
    const done = await fillMonth(
      accountId,
      await mainBusinessId(accountId),
      {
        count: Number(args.count),
        weekdays,
        topic: typeof args.notes === "string" ? args.notes : "",
        kind: KINDS[args.kind as KindName],
        language: args.language as WritingLanguage,
        tone: args.tone as Tone,
        start: typeof args.start_day === "string" ? args.start_day : undefined,
        timeZone: schedule.timeZone ?? FALLBACK_TIME_ZONE,
        withImage: args.with_image === true || args.with_image === "true",
        unassigned: true,
      },
      keyOf(args),
    );
    if (!done.ok) return fail(done.error === "saldo" ? "saldo" : `post_${done.error}`);
    const toView = await viewsOf(accountId);
    return { posts: done.created.map(toView), creditsCharged: done.charged, failed: done.failed, imagesFailed: done.imagesFailed };
  },
});

const generatePostImageTool = defineAction({
  name: "generate_post_image",
  description: `Generate a photo-realistic image for a post with AI and store it like an uploaded photo. Send prompt, or post_id or text to build the prompt from the post and the business in language; with post_id the image is attached to that draft unless attach is false. Prompts asking for real people, other brands or logos, or text are refused before any charge. Costs ${priceOf(POST_IMAGE_ITEM)} per image (postImage in get_credits); a blocked or failed image is not charged. ${PRICE_NOTE} Needs a Gemini key on the server.`,
  scope: "run",
  method: "POST",
  path: "/posts/images",
  idempotency: "replay",
  input: z.object({
    prompt: z.string().max(IMAGE_PROMPT_MAX).optional().describe("What the image shows. Leave it out to build it from post_id or text."),
    post_id: postId.optional().describe("Calendar post to draw from and attach the image to."),
    text: z.string().max(1500).optional().describe("Post text to draw from when there is no post_id."),
    language: writingLanguage.describe("Language of the prompt the app writes from post_id or text."),
    style: z.enum(IMAGE_RECIPES).default("auto").describe("photo improves the photo in reference_urls."),
    reference_urls: z.array(z.string().max(500)).max(IMAGE_REFERENCES_MAX).optional().describe("Photos to follow, from upload_post_photo or list_profile_photos. Omit for the saved ones."),
    use_logo: flag.describe("true to add the saved logo."),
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
    const business = target?.profileId ?? (await mainBusinessId(accountId));
    const prompt = given ?? (await defaultImagePrompt(accountId, business, writing, source!));
    const order = { prompt, recipe: args.style as ImageRecipe, references: (args.reference_urls as string[] | undefined) ?? null, logo: args.use_logo === true || args.use_logo === "true" };
    const image = await paidPostImage(accountId, business, order, keyOf(args), async (made) => ({
      ok: true as const,
      ...made,
      post: attach ? await change(accountId, { tipo: "editar", id: target.id, imageUrl: made.url }, target.id) : null,
    }));
    if (!image.ok) return fail(image.error === "saldo" ? "saldo" : `image_${image.error}`);
    return { imageId: image.imageId, url: image.url, prompt: image.prompt, creditsCharged: image.charged, post: image.post };
  },
});

export const POST_AI_ACTIONS: AccountAction[] = [writePostDraftAction, fillPostMonth, generatePostImageTool];
