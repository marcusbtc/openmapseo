import type { CtaKind } from "@/platform/google-business/local-posts";

import { googleTextOf } from "../ai-writer";
import type { Post } from "../model";

const GOOGLE_CTA: Record<Post["cta"]["tipo"], CtaKind | "none"> = { nenhum: "none", ligar: "CALL", saber_mais: "LEARN_MORE", reservar: "BOOK", pedir: "ORDER" };

export type GoogleInput = { text: unknown; cta: unknown; ctaUrl: unknown; image: unknown };

export function googleInputOf(post: Post, image?: unknown): GoogleInput {
  return { text: googleTextOf(post), cta: GOOGLE_CTA[post.cta.tipo], ctaUrl: "url" in post.cta ? post.cta.url : undefined, image: image ?? post.imageUrl };
}
