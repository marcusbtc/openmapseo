import { createHmac, timingSafeEqual } from "crypto";

import { listingBody, readEdit, readListing, type Edit, type BodyError, type EditError, type GoogleListing } from "./listing";
import { codeOf, type GoogleErrorCode } from "./local-posts-api";

export const INFO = "https://mybusinessbusinessinformation.googleapis.com/v1";
export const READ_LISTING = ["name", "title", "profile", "regularHours", "serviceItems", "categories", "metadata"].join(",");

export type ListingErrorCode = Exclude<GoogleErrorCode, "nao_editavel"> | BodyError;

export class GoogleListingError extends Error {
  constructor(
    readonly codigo: ListingErrorCode,
    readonly detalhe: string | null = null,
  ) {
    super(codigo);
  }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 15_000;

function googleMessage(body: unknown): string | null {
  const m = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof m === "string" && m.trim() ? m.replace(/\s+/g, " ").trim().slice(0, 200) : null;
}

export function listingClient({ token, local, idioma = "pt-BR", fetch: f = fetch }: { token: string; local: string; idioma?: string; fetch?: Fetch }) {
  const m = local.match(/^accounts\/[\w-]+\/(locations\/[\w-]+)$/);
  if (!m) throw new GoogleListingError("nao_encontrado", "connection without the business");
  const url = `${INFO}/${m[1]}`;

  async function ask(metodo: "GET" | "PATCH", address: string, body?: unknown): Promise<unknown> {
    let r: Response;
    try {
      r = await f(address, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      throw new GoogleListingError("indisponivel");
    }
    const text = await r.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!r.ok) {
      const code = codeOf(r.status, json);
      throw new GoogleListingError(code === "nao_editavel" ? "recusado" : code, code === "recusado" ? googleMessage(json) : null);
    }
    return json;
  }

  const readRaw = () => ask("GET", `${url}?readMask=${READ_LISTING}`);

  return {
    async ler(): Promise<GoogleListing> {
      return readListing(await readRaw());
    },
    async save(edit: Edit, beforeWrite: (sent: SentListing) => Promise<void> = async () => {}): Promise<SavedListing> {
      const before = await readRaw();
      const c = listingBody(before, edit, idioma);
      if (!c.ok) throw new GoogleListingError(c.erro);
      if (!c.mascara.length) throw new GoogleListingError("nada_mudou");
      await beforeWrite({ corpo: c.corpo, mascara: c.mascara });
      await ask("PATCH", `${url}?updateMask=${c.mascara.join(",")}`, c.corpo);
      const raw = await readRaw().catch(() => ({ ...(before && typeof before === "object" ? before : {}), ...c.corpo }));
      return { ficha: readListing(raw), raw, mascara: c.mascara };
    },
  };
}

export type ListingClient = ReturnType<typeof listingClient>;

export type SavedListing = { ficha: GoogleListing; raw: unknown; mascara: string[] };

export type SentListing = { corpo: Record<string, unknown>; mascara: string[] };

export type ListingTarget = { profileId: string; location: string };

function signEdit(secret: Buffer | string, accountId: string, target: ListingTarget, e: Edit): string {
  const data = JSON.stringify([accountId, "ficha", target.profileId, target.location, e.descricao ?? null, e.horario ?? null, e.servicos ?? null]);
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export type ListingPreview = { ok: true; edit: Edit; assinatura: string } | { ok: false; erro: EditError };

export function prepareEdit(secret: Buffer | string, accountId: string, target: ListingTarget, input: unknown): ListingPreview {
  const r = readEdit(input);
  if (!r.ok) return r;
  return { ok: true, edit: r.edit, assinatura: signEdit(secret, accountId, target, r.edit) };
}

export type ConfirmedSave = { ok: true; saved: SavedListing } | { ok: false; erro: EditError | ListingErrorCode | "confirmar"; detalhe?: string | null };

export async function saveConfirmed(p: {
  segredo: Buffer | string;
  accountId: string;
  target: ListingTarget;
  input: unknown;
  assinatura: unknown;
  confirmed: unknown;
  use: (fn: (c: ListingClient) => Promise<SavedListing>) => Promise<SavedListing>;
  beforeWrite?: (sent: SentListing) => Promise<void>;
}): Promise<ConfirmedSave> {
  if (p.confirmed !== true) return { ok: false, erro: "confirmar" };
  const preview = prepareEdit(p.segredo, p.accountId, p.target, p.input);
  if (!preview.ok) return preview;
  const received = Buffer.from(typeof p.assinatura === "string" ? p.assinatura : "");
  const expected = Buffer.from(preview.assinatura);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return { ok: false, erro: "confirmar" };
  try {
    return { ok: true, saved: await p.use((c) => c.save(preview.edit, p.beforeWrite)) };
  } catch (e) {
    if (e instanceof GoogleListingError) return { ok: false, erro: e.codigo, detalhe: e.detalhe };
    throw e;
  }
}
