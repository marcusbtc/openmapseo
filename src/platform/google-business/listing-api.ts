import { createHmac, timingSafeEqual } from "crypto";

import { googleCaller, refusalText, type Fetch, type GoogleFailureCode } from "./google-request";
import { listingBody, readEdit, readListing, type Edit, type BodyError, type EditError, type GoogleListing } from "./listing";

export const INFO = "https://mybusinessbusinessinformation.googleapis.com/v1";
export const READ_LISTING = ["name", "title", "profile", "regularHours", "serviceItems", "categories", "metadata"].join(",");

export type ListingErrorCode = GoogleFailureCode | "nada_mudou" | BodyError;

export class GoogleListingError extends Error {
  constructor(
    readonly code: ListingErrorCode,
    readonly detail: string | null = null,
  ) {
    super(code);
  }
}

export function listingClient({ token, local, language = "pt-BR", fetch }: { token: string; local: string; language?: string; fetch?: Fetch }) {
  const m = local.match(/^accounts\/[\w-]+\/(locations\/[\w-]+)$/);
  if (!m) throw new GoogleListingError("nao_encontrado", "connection without the business");
  const url = `${INFO}/${m[1]}`;
  const ask = googleCaller({ token, fetch, failed: (failure) => new GoogleListingError(failure.code, refusalText(failure)) });

  const readRaw = () => ask("GET", `${url}?readMask=${READ_LISTING}`);

  return {
    async read(): Promise<GoogleListing> {
      return readListing(await readRaw());
    },
    async save(edit: Edit, beforeWrite: (sent: SentListing) => Promise<void> = async () => {}): Promise<SavedListing> {
      const before = await readRaw();
      const c = listingBody(before, edit, language);
      if (!c.ok) throw new GoogleListingError(c.error);
      if (!c.mask.length) throw new GoogleListingError("nada_mudou");
      await beforeWrite({ body: c.body, mask: c.mask });
      await ask("PATCH", `${url}?updateMask=${c.mask.join(",")}`, c.body);
      const raw = await readRaw().catch(() => ({ ...(before && typeof before === "object" ? before : {}), ...c.body }));
      return { listing: readListing(raw), raw, mask: c.mask };
    },
  };
}

export type ListingClient = ReturnType<typeof listingClient>;

export type SavedListing = { listing: GoogleListing; raw: unknown; mask: string[] };

export type SentListing = { body: Record<string, unknown>; mask: string[] };

export type ListingTarget = { profileId: string; location: string };

function signEdit(secret: Buffer | string, accountId: string, target: ListingTarget, e: Edit): string {
  const hours = e.horario?.map((p) => ({ dia: p.day, abre: p.opens, fecha: p.closes })) ?? null;
  const services = e.servicos?.map((s) => ({ nome: s.name, descricao: s.description })) ?? null;
  const data = JSON.stringify([accountId, "ficha", target.profileId, target.location, e.descricao ?? null, hours, services]);
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export type ListingPreview = { ok: true; edit: Edit; signature: string } | { ok: false; error: EditError };

export function prepareEdit(secret: Buffer | string, accountId: string, target: ListingTarget, input: unknown): ListingPreview {
  const r = readEdit(input);
  if (!r.ok) return r;
  return { ok: true, edit: r.edit, signature: signEdit(secret, accountId, target, r.edit) };
}

export type ConfirmedSave = { ok: true; saved: SavedListing } | { ok: false; error: EditError | ListingErrorCode | "confirmar"; detail?: string | null };

export async function saveConfirmed(p: {
  secret: Buffer | string;
  accountId: string;
  target: ListingTarget;
  input: unknown;
  signature: unknown;
  confirmed: unknown;
  use: (fn: (c: ListingClient) => Promise<SavedListing>) => Promise<SavedListing>;
  beforeWrite?: (sent: SentListing) => Promise<void>;
}): Promise<ConfirmedSave> {
  if (p.confirmed !== true) return { ok: false, error: "confirmar" };
  const preview = prepareEdit(p.secret, p.accountId, p.target, p.input);
  if (!preview.ok) return preview;
  const received = Buffer.from(typeof p.signature === "string" ? p.signature : "");
  const expected = Buffer.from(preview.signature);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return { ok: false, error: "confirmar" };
  try {
    return { ok: true, saved: await p.use((c) => c.save(preview.edit, p.beforeWrite)) };
  } catch (e) {
    if (e instanceof GoogleListingError) return { ok: false, error: e.code, detail: e.detail };
    throw e;
  }
}
