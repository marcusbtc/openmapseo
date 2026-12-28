import { createHmac, timingSafeEqual } from "crypto";

import { googleCaller, loopbackBase, refusalWithReasons, type Fetch, type GoogleFailureCode } from "./google-request";
import { editBody, newBody, readLocalPost, readDraft, type DraftError, type GooglePost, type Draft } from "./local-posts";

export const V4 = "https://mybusiness.googleapis.com/v4";

export type GoogleErrorCode = GoogleFailureCode | "nada_mudou" | "nao_editavel";

export class LocalPostsError extends Error {
  constructor(
    readonly code: GoogleErrorCode,
    readonly detail: string | null = null,
  ) {
    super(code);
  }
}

export function myBusinessCaller(access: { token: string; fetch?: Fetch }) {
  return googleCaller({ ...access, failed: (failure) => new LocalPostsError(failure.code, refusalWithReasons(failure)) });
}

const POSTS_PER_PAGE = 20;
export const MAX_POSTS_PER_PAGE = 100;

export function localPostsBase(override: string | undefined = process.env.GOOGLE_POSTS_API_URL): string {
  return loopbackBase(override, V4);
}

export function localPostsClient({ token, local, language = "pt-BR", fetch, base = localPostsBase() }: { token: string; local: string; language?: string; fetch?: Fetch; base?: string }) {
  if (!/^accounts\/[\w-]+\/locations\/[\w-]+$/.test(local)) throw new LocalPostsError("nao_encontrado", "connection without the business");

  const ask = myBusinessCaller({ token, fetch });

  const read = (v: unknown): GooglePost => {
    const p = readLocalPost(v);
    if (!p) throw new LocalPostsError("indisponivel", "response without a post");
    return p;
  };

  const doLocal = (name: string) => {
    if (!name.startsWith(`${local}/localPosts/`) || !/^[\w/-]+$/.test(name)) throw new LocalPostsError("nao_encontrado");
    return `${base}/${name}`;
  };

  return {
    async list(howMany: number = POSTS_PER_PAGE): Promise<GooglePost[]> {
      const j = (await ask("GET", `${base}/${local}/localPosts?pageSize=${howMany}`)) as { localPosts?: unknown[] } | null;
      return (j?.localPosts ?? []).map(readLocalPost).filter((p): p is GooglePost => p !== null);
    },
    async create(r: Draft): Promise<GooglePost> {
      return read(await ask("POST", `${base}/${local}/localPosts`, newBody(r, language)));
    },
    async edit(name: string, r: Draft): Promise<GooglePost> {
      const url = doLocal(name);
      const before = read(await ask("GET", url));
      if (!before.editable) throw new LocalPostsError("nao_editavel");
      const { mask, body } = editBody(before, r);
      if (!mask.length) throw new LocalPostsError("nada_mudou");
      return read(await ask("PATCH", `${url}?updateMask=${mask.join(",")}`, body));
    },
  };
}

function signPreview(secret: Buffer | string, accountId: string, target: string, r: Draft, location: string | null): string {
  const data = JSON.stringify([accountId, location ?? "", target, r.text, r.cta, r.ctaUrl, r.image]);
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export type LocalPostsClient = ReturnType<typeof localPostsClient>;

const REPEAT_WINDOW_MS = 60 * 60_000;
const words = (text: string) => text.replace(/\s+/g, " ").trim();

function sameContent(post: GooglePost, draft: Draft): boolean {
  return words(post.text) === words(draft.text) && post.cta === draft.cta && post.ctaUrl === draft.ctaUrl && Boolean(post.image) === Boolean(draft.image);
}

async function createOnce(client: LocalPostsClient, draft: Draft, othersPosts: ReadonlySet<string>): Promise<GooglePost> {
  const since = Date.now() - REPEAT_WINDOW_MS;
  const alreadyThere = async () =>
    (await client.list(MAX_POSTS_PER_PAGE)).find((post) => !othersPosts.has(post.name) && post.createdAt !== null && Date.parse(post.createdAt) >= since && sameContent(post, draft));
  const earlier = await alreadyThere();
  if (earlier) return earlier;
  try {
    return await client.create(draft);
  } catch (error) {
    const answerLost = error instanceof LocalPostsError && error.code === "indisponivel";
    const late = answerLost ? await alreadyThere().catch(() => undefined) : undefined;
    if (late) return late;
    throw error;
  }
}

const POST_NAME = /^accounts\/[\w-]+\/locations\/[\w-]+\/localPosts\/[\w-]+$/;

function isPostTarget(v: unknown): v is string {
  return v === "novo" || (typeof v === "string" && POST_NAME.test(v));
}

export type Preview = { ok: true; draft: Draft; signature: string } | { ok: false; error: DraftError | "nao_encontrado" };

export function preparePreview(secret: Buffer | string, accountId: string, target: unknown, input: unknown, location: string | null = null): Preview {
  if (!isPostTarget(target)) return { ok: false, error: "nao_encontrado" };
  const r = readDraft(input);
  if (!r.ok) return r;
  return { ok: true, draft: r.draft, signature: signPreview(secret, accountId, target, r.draft, location) };
}

export type PublishResult = { ok: true; post: GooglePost } | { ok: false; error: DraftError | GoogleErrorCode | "confirmar"; detail?: string | null };

export async function publishConfirmed(p: {
  secret: Buffer | string;
  accountId: string;
  target: unknown;
  input: unknown;
  signature: unknown;
  confirmed: unknown;
  location?: string | null;
  othersPosts?: ReadonlySet<string>;
  use: (fn: (c: LocalPostsClient) => Promise<GooglePost>) => Promise<GooglePost>;
}): Promise<PublishResult> {
  if (p.confirmed !== true) return { ok: false, error: "confirmar" };
  const preview = preparePreview(p.secret, p.accountId, p.target, p.input, p.location ?? null);
  if (!preview.ok) return preview;
  const received = Buffer.from(typeof p.signature === "string" ? p.signature : "");
  const expected = Buffer.from(preview.signature);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return { ok: false, error: "confirmar" };
  const target = p.target as string;
  try {
    const post = await p.use((c) => (target === "novo" ? createOnce(c, preview.draft, p.othersPosts ?? new Set()) : c.edit(target, preview.draft)));
    return { ok: true, post };
  } catch (e) {
    if (e instanceof LocalPostsError) return { ok: false, error: e.code, detail: e.detail };
    throw e;
  }
}
