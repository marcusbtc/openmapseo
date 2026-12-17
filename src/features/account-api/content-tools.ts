import "server-only";

import { z } from "zod";

import { changeAccountSchedule } from "@/features/posts/schedule";
import { deliverReply, markReviewsSeen } from "@/features/reviews/replies";
import { PHOTO_INPUT_MAX } from "@/platform/google-business/post-photo";
import { uploadPostPhoto } from "@/platform/google-business/post-photo-upload";

import { defineAction, type AccountAction } from "./action";
import { AccountApiError } from "./failures";
import { keyOwner, requireKeyWriter } from "./owner";
import { fail, idempotencyKey } from "./shared";

const reviewId = z.string().min(1).max(300).describe("Review id from list_reviews.");

export function base64Field(maxBytes: number, what: string) {
  return z
    .string()
    .min(4)
    .max(Math.ceil(maxBytes / 3) * 4 + 100)
    .describe(`${what} as base64, at most ${Math.round((maxBytes / 1024 / 1024) * 10) / 10} MB before encoding. A data: URL prefix is accepted.`);
}

export function decodeBase64(value: string, field: string): Buffer {
  const body = value.replace(/^data:[\w/+.-]+;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new AccountApiError(400, "invalid_params", `${field}: not valid base64.`);
  return Buffer.from(body, "base64");
}

const deliverReviewReply = defineAction({
  name: "deliver_review_reply",
  description: "Mark an approved reply as delivered: someone copies it and posts it on Google by hand. Returns a WhatsApp link with the reply text for that person. Free. Nothing is sent to Google. Delivering a delivered reply changes nothing.",
  scope: "write",
  method: "POST",
  path: "/reviews/deliver",
  input: z.object({ id: reviewId }),
  output: z.object({ id: z.string(), phase: z.literal("delivered"), link: z.string().describe("WhatsApp link that carries the reply text, to the phone of the person who created this key when it has one.") }),
  async run(context, args) {
    const owner = await requireKeyWriter(context);
    const phone = owner?.phone ?? (await keyOwner(context))?.phone ?? null;
    const done = await deliverReply(context.accountId, String(args.id), phone);
    if (!done.ok) return fail(done.codigo);
    return { id: String(args.id), phase: "delivered" as const, link: done.link };
  },
});

const markReviewsSeenAction = defineAction({
  name: "mark_reviews_seen",
  description: "Mark new and changed reviews as seen, so list_reviews with changed=true stops returning them. Send ids to mark only those; omit them for every review. Free.",
  scope: "write",
  method: "POST",
  path: "/reviews/seen",
  input: z.object({ ids: z.array(reviewId).min(1).max(500).optional().describe("Review ids from list_reviews. Omit for every review.") }),
  output: z.object({ marked: z.number().describe("Reviews that were new or changed and are now seen.") }),
  async run(context, args) {
    await requireKeyWriter(context);
    return { marked: await markReviewsSeen(context.accountId, Array.isArray(args.ids) ? (args.ids as string[]) : undefined) };
  },
});

const setPostPhone = defineAction({
  name: "set_post_phone",
  description: "Set the phone number that the Call button of calendar posts dials. Free. Nothing is sent to Google.",
  scope: "write",
  method: "POST",
  path: "/post-calendar/phone",
  input: z.object({ phone: z.string().min(4).max(40).describe("Phone with country code, for example +1 512 555 0100.") }),
  output: z.object({ phone: z.string().describe("The number as stored, digits with country code.") }),
  async run(context, args) {
    await requireKeyWriter(context);
    const changed = await changeAccountSchedule(context.accountId, { tipo: "telefone", telefone: String(args.phone) });
    if (!changed.ok) return fail(changed.erro === "ilegivel" || changed.erro === "conta" ? changed.erro : `post_${changed.erro}`);
    return { phone: changed.agenda.telefone };
  },
});

const uploadPostPhotoAction = defineAction({
  name: "upload_post_photo",
  description: "Upload a photo for a Google post and get the https address to pass to publish_google_post as image_url. JPEG, PNG or WebP, at least 250 pixels on a side; it is turned into a JPEG of at most 2048 pixels. Free. Nothing is sent to Google.",
  scope: "write",
  method: "POST",
  path: "/google-posts/photos",
  idempotency: "replay",
  input: z.object({ photo_base64: base64Field(PHOTO_INPUT_MAX, "The photo"), idempotency_key: idempotencyKey }),
  output: z.object({ url: z.string().describe("Public https address of the photo."), width: z.number(), height: z.number() }),
  async run(context, args) {
    await requireKeyWriter(context);
    const done = await uploadPostPhoto(new Uint8Array(decodeBase64(String(args.photo_base64), "photo_base64")));
    if (!done.ok) return fail(done.erro);
    return { url: done.url, width: done.width, height: done.height };
  },
});

export const CONTENT_ACTIONS: AccountAction[] = [deliverReviewReply, markReviewsSeenAction, setPostPhone, uploadPostPhotoAction];
