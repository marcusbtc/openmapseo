import { createHmac, timingSafeEqual } from "crypto";

import { googleCaller, loopbackBase, refusalWithReasons, type Fetch, type GoogleFailureCode } from "./google-request";
import { editBody, newBody, readLocalPost, readDraft, type DraftError, type GooglePost, type Draft } from "./local-posts";

export const V4 = "https://mybusiness.googleapis.com/v4";

export type GoogleErrorCode = GoogleFailureCode | "nada_mudou" | "nao_editavel";

export class LocalPostsError extends Error {
  constructor(
    readonly codigo: GoogleErrorCode,
    readonly detalhe: string | null = null,
  ) {
    super(codigo);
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

export function localPostsClient({ token, local, idioma = "pt-BR", fetch, base = localPostsBase() }: { token: string; local: string; idioma?: string; fetch?: Fetch; base?: string }) {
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
    async criar(r: Draft): Promise<GooglePost> {
      return read(await ask("POST", `${base}/${local}/localPosts`, newBody(r, idioma)));
    },
    async editar(name: string, r: Draft): Promise<GooglePost> {
      const url = doLocal(name);
      const before = read(await ask("GET", url));
      if (!before.editavel) throw new LocalPostsError("nao_editavel");
      const { mascara, corpo } = editBody(before, r);
      if (!mascara.length) throw new LocalPostsError("nada_mudou");
      return read(await ask("PATCH", `${url}?updateMask=${mascara.join(",")}`, corpo));
    },
  };
}

function signPreview(secret: Buffer | string, accountId: string, target: string, r: Draft, location: string | null): string {
  const data = JSON.stringify([accountId, location ?? "", target, r.texto, r.cta, r.ctaUrl, r.imagem]);
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export type LocalPostsClient = ReturnType<typeof localPostsClient>;

const POST_NAME = /^accounts\/[\w-]+\/locations\/[\w-]+\/localPosts\/[\w-]+$/;

function isPostTarget(v: unknown): v is string {
  return v === "novo" || (typeof v === "string" && POST_NAME.test(v));
}

export type Preview = { ok: true; rascunho: Draft; assinatura: string } | { ok: false; erro: DraftError | "nao_encontrado" };

export function preparePreview(secret: Buffer | string, accountId: string, target: unknown, input: unknown, location: string | null = null): Preview {
  if (!isPostTarget(target)) return { ok: false, erro: "nao_encontrado" };
  const r = readDraft(input);
  if (!r.ok) return r;
  return { ok: true, rascunho: r.rascunho, assinatura: signPreview(secret, accountId, target, r.rascunho, location) };
}

export type PublishResult = { ok: true; post: GooglePost } | { ok: false; erro: DraftError | GoogleErrorCode | "confirmar"; detalhe?: string | null };

export async function publishConfirmed(p: {
  segredo: Buffer | string;
  accountId: string;
  alvo: unknown;
  input: unknown;
  assinatura: unknown;
  confirmed: unknown;
  location?: string | null;
  use: (fn: (c: LocalPostsClient) => Promise<GooglePost>) => Promise<GooglePost>;
}): Promise<PublishResult> {
  if (p.confirmed !== true) return { ok: false, erro: "confirmar" };
  const preview = preparePreview(p.segredo, p.accountId, p.alvo, p.input, p.location ?? null);
  if (!preview.ok) return preview;
  const received = Buffer.from(typeof p.assinatura === "string" ? p.assinatura : "");
  const expected = Buffer.from(preview.assinatura);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return { ok: false, erro: "confirmar" };
  const target = p.alvo as string;
  try {
    const post = await p.use((c) => (target === "novo" ? c.criar(preview.rascunho) : c.editar(target, preview.rascunho)));
    return { ok: true, post };
  } catch (e) {
    if (e instanceof LocalPostsError) return { ok: false, erro: e.codigo, detalhe: e.detalhe };
    throw e;
  }
}
