import "server-only";

import { z } from "zod";

import { dirPosts } from "@/features/posts/archive";
import { googleInputOf } from "@/features/posts/google-post/google-input";
import { otherGoogleNames, readPublications, recordPublication } from "@/features/posts/published";
import type { Post } from "@/features/posts/model";
import { businessTarget } from "@/features/posts/post-business";
import { earlierScheduledAttempt } from "@/features/posts/scheduling/already-on-google";
import { markPublishedNow } from "@/features/posts/scheduling/scheduler";
import { PROFILES_PER_POST } from "@/features/posts/scheduling/multi-profile";
import { CTA_KINDS, type GooglePost } from "@/platform/google-business/local-posts";
import { editState, preparePost, profileLocation, profilePhotos, publishPost } from "@/platform/google-business/posts";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { keyOwner } from "@/features/account-api/owner";
import { checkGoogleProfile, CONNECTION_STATES, fail, googleConnection, googleProfileId, idempotencyKey, language } from "@/features/account-api/shared";
import { findPost, postId, profileIds } from "./calendar-post";

const listGooglePosts = defineAction({
  name: "list_google_posts",
  description: "The posts that are live on the connected Google Business listing, read from Google. Needs Google Business connected.",
  scope: "read",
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
    if (state.type !== "conectado") return { connection, location: "local" in state ? state.local : null, posts: [] };
    return {
      connection,
      location: state.local,
      posts: state.posts.map((p) => ({ name: p.name, kind: p.type, editable: p.editable, state: p.state, createdAt: p.createdAt, link: p.link, text: p.text, cta: p.cta, ctaUrl: p.ctaUrl, imageUrl: p.image })),
    };
  },
});

async function postLocation(accountId: string, item: Post, args: Record<string, unknown>): Promise<string | null> {
  if (!item.profileId) {
    await checkGoogleProfile(accountId, args);
    return null;
  }
  if (typeof args.profile_id === "string" && args.profile_id !== item.profileId) return fail("post_otherBusiness");
  const business = await businessTarget(accountId, item.profileId);
  return business.ok ? business.location : fail("sem_perfil");
}

async function calendarInput(accountId: string, id: string, args: Record<string, unknown>): Promise<{ input: ReturnType<typeof googleInputOf>; target: string; location: string | null; othersPosts?: Set<string>; earlier: GooglePost | null }> {
  if (args.text !== undefined || args.cta !== undefined || args.cta_url !== undefined) {
    throw new AccountApiError(400, "invalid_params", "post_id: send either post_id or text, cta and cta_url. The calendar post already has its text and button.");
  }
  const item = await findPost(accountId, id);
  if (item.fase !== "aprovado") return fail("post_aprovarAntes");
  const publication = (await readPublications(dirPosts(), accountId))[id];
  const location = await postLocation(accountId, item, args);
  const target = typeof args.post_name === "string" ? args.post_name : (publication?.googleName ?? "novo");
  const earlier = target === "novo" ? await earlierPost(accountId, item, location) : null;
  return { input: googleInputOf(item, args.image_url), target, location, othersPosts: await otherGoogleNames(dirPosts(), accountId, id), earlier };
}

async function earlierPost(accountId: string, item: Post, location: string | null): Promise<GooglePost | null> {
  const attempt = await earlierScheduledAttempt(accountId, item, location);
  return attempt.known ? attempt.post : fail("g_indisponivel");
}

const publishGooglePost = defineAction({
  name: "publish_google_post",
  description:
    "Publish a post on the connected Google Business listing, or replace the text of one that is already there. Send post_id to publish an approved post of the calendar (its text and button go out and the calendar marks it as published), or send text for a post that is not in the calendar. This changes what the public sees on Google, so confirm must be true. Send idempotency_key so a retry does not post twice. A new post with the text, button and photo choice of a post that Google created in the last hour is taken as that post, and nothing is sent. Needs Google Business connected.",
  scope: "run",
  path: "/google-posts",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    post_id: postId.optional().describe("Id of an approved calendar post from list_posts. It goes to the business of the post. Do not send text, cta or cta_url with it."),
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
    const calendarId = typeof args.post_id === "string" ? args.post_id : null;
    if (calendarId === null) await checkGoogleProfile(accountId, args);
    if (calendarId === null && typeof args.text !== "string") throw new AccountApiError(400, "invalid_params", "text: send text or post_id.");
    const { input, target, location, othersPosts, earlier } = calendarId
      ? await calendarInput(accountId, calendarId, args)
      : { input: { text: args.text, cta: args.cta ?? "none", ctaUrl: args.cta_url, image: args.image_url }, target: typeof args.post_name === "string" ? args.post_name : "novo", location: null, othersPosts: undefined, earlier: null };
    const preview = preparePost(accountId, target, input, location);
    if (!preview.ok) return fail(preview.error);
    const done = earlier ? { ok: true as const, post: earlier } : await publishPost(accountId, String(args.language), { target, input, signature: preview.signature, confirmed: args.confirm, othersPosts }, location);
    if (!done.ok) return fail(done.error === "confirmar" || isDraftError(done.error) ? done.error : `g_${done.error}`);
    if (calendarId) {
      const at = new Date();
      await recordPublication(dirPosts(), accountId, calendarId, { at: at.toISOString(), googleName: done.post.name });
      await markPublishedNow(accountId, calendarId, done.post.name, at);
    }
    return { name: done.post.name, state: done.post.state, link: done.post.link, text: done.post.text, postId: calendarId, profiles: [] };
  },
});

async function publishToProfiles(context: AccountContext, args: Record<string, unknown>) {
  const { accountId } = context;
  if (typeof args.post_id === "string" || typeof args.post_name === "string" || typeof args.profile_id === "string") {
    throw new AccountApiError(400, "invalid_params", "profile_ids: send text, cta and cta_url without post_id, post_name or profile_id.");
  }
  if (typeof args.text !== "string") throw new AccountApiError(400, "invalid_params", "text: send text with profile_ids.");
  const owner = await keyOwner(context);
  const input = { text: args.text, cta: args.cta ?? "none", ctaUrl: args.cta_url, image: args.image_url };
  const preview = preparePost(accountId, "novo", input);
  if (!preview.ok) return fail(preview.error);
  const ids = [...new Set(args.profile_ids as string[])];
  const locations = await Promise.all(ids.map(async (profileId) => ({ profileId, location: owner && owner.profiles && !owner.profiles.includes(profileId) ? null : await profileLocation(accountId, profileId) })));
  if (locations.some((item) => !item.location)) return fail("sem_perfil");
  const profiles: Array<{ profileId: string; published: boolean; name: string | null; error: { code: string; message: string | null } | null }> = [];
  let first: { name: string; state: string | null; link: string | null; text: string } | null = null;
  for (const item of locations) {
    const signed = preparePost(accountId, "novo", input, item.location);
    const done = signed.ok ? await publishPost(accountId, String(args.language), { target: "novo", input, signature: signed.signature, confirmed: args.confirm }, item.location) : signed;
    if (done.ok) {
      first ??= done.post;
      profiles.push({ profileId: item.profileId, published: true, name: done.post.name, error: null });
    } else {
      profiles.push({ profileId: item.profileId, published: false, name: null, error: { code: done.error, message: "detail" in done ? (done.detail ?? null) : null } });
    }
  }
  if (!first) {
    const code = profiles[0]?.error?.code ?? "indisponivel";
    return fail(code === "confirmar" || isDraftError(code) ? code : `g_${code}`);
  }
  return { name: first.name, state: first.state, link: first.link, text: first.text, postId: null, profiles };
}

function isDraftError(code: string): boolean {
  return ["texto_vazio", "texto_longo", "cta_invalido", "cta_url", "imagem_url"].includes(code);
}

const listProfilePhotos = defineAction({
  name: "list_profile_photos",
  description: "The photos on the connected Google Business Profile, read from Google, to use as image_url of a calendar post. Free. Needs Google Business connected.",
  scope: "read",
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
    if (!result.ok && (result.error === "desconectado" || result.error === "caiu")) return { connected: false, photos: [] };
    if (!result.ok) return fail(`g_${result.error}`);
    return { connected: true, photos: result.photos.map((photo) => ({ url: photo.url, thumbnailUrl: photo.thumbnailUrl, category: photo.category })) };
  },
});

export const GOOGLE_POST_ACTIONS: AccountAction[] = [listGooglePosts, publishGooglePost, listProfilePhotos];
