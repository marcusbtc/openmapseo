import type { ReviewInput } from "@/features/reviews/machine";

import { LocalPostsError, loopbackBase, requestGoogle, V4 } from "./local-posts-api";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const RESPONSE_MAX_BYTES = 4096;
const PAGES_MAX = 4;

const LOCAL = /^accounts\/[\w-]+\/locations\/[\w-]+$/;
const REVIEW_NAME = /^accounts\/[\w-]+\/locations\/[\w-]+\/reviews\/[\w-]+$/;

export function isGoogleReview(id: unknown): id is string {
  return typeof id === "string" && REVIEW_NAME.test(id);
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function readReviewItem(v: unknown): ReviewInput | null {
  const r = obj(v);
  const id = str(r.name);
  const stars = STARS[String(r.starRating)];
  const createdAt = str(r.createTime);
  if (!isGoogleReview(id) || !stars || !createdAt) return null;
  return {
    id,
    autor: str(obj(r.reviewer).displayName) ?? "Cliente",
    estrelas: stars,
    texto: str(r.comment) ?? "",
    criadaEm: createdAt,
    respostaGoogle: str(obj(r.reviewReply).comment),
  };
}

export function reviewsBase(override: string | undefined = process.env.GOOGLE_REVIEWS_API_URL): string {
  return loopbackBase(override, V4);
}

export function reviewsClient({ token, local, fetch: f = fetch, base = reviewsBase() }: { token: string; local: string; fetch?: Fetch; base?: string }) {
  if (!LOCAL.test(local)) throw new LocalPostsError("nao_encontrado", "connection without the business");

  const ask = (metodo: "GET" | "PUT", url: string, body?: unknown) => requestGoogle(f, token, metodo, url, body);
  const requireOwnReview = (name: string) => {
    if (!isGoogleReview(name) || !name.startsWith(`${local}/reviews/`)) throw new LocalPostsError("nao_encontrado");
  };

  return {
    async list(): Promise<ReviewInput[]> {
      const all: ReviewInput[] = [];
      let page: string | null = null;
      for (let i = 0; i < PAGES_MAX; i += 1) {
        const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc" });
        if (page) q.set("pageToken", page);
        const j = obj(await ask("GET", `${base}/${local}/reviews?${q.toString()}`));
        for (const r of Array.isArray(j.reviews) ? j.reviews : []) {
          const read = readReviewItem(r);
          if (read) all.push(read);
        }
        page = str(j.nextPageToken);
        if (!page) break;
      }
      return all;
    },

    async read(name: string): Promise<ReviewInput> {
      requireOwnReview(name);
      const review = readReviewItem(await ask("GET", `${base}/${name}`));
      if (review?.id !== name) throw new LocalPostsError("indisponivel");
      return review;
    },

    async reply(name: string, text: string): Promise<string> {
      requireOwnReview(name);
      const comment = text.trim();
      if (!comment) throw new LocalPostsError("recusado", "empty reply");
      if (Buffer.byteLength(comment, "utf8") > RESPONSE_MAX_BYTES) throw new LocalPostsError("recusado", "reply too long for Google");
      const j = obj(await ask("PUT", `${base}/${name}/reply`, { comment }));
      return str(j.comment) ?? comment;
    },
  };
}

export type ReviewsClient = ReturnType<typeof reviewsClient>;
