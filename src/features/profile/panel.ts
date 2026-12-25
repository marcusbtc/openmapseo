import type { IdItem } from "@/features/health/health";
import type { EditPart, GoogleListing } from "@/platform/google-business/listing";

import type { Board, LiveGoogle } from "./board";
import { isUnread } from "./board-reading";

type MissingLink = { kind: "connect" | "renew"; oauth: boolean } | { kind: "link" };
type BoardStep = { kind: "fix"; item: IdItem } | { kind: "read" | "done" };
export type GoogleLink = { kind: "on" } | MissingLink | { kind: "error"; code: string };
export type NextStep = MissingLink | BoardStep;

export type EditableItem = "telefone" | "site" | "endereco" | "atributos" | EditPart;
export type Edits = { items: EditableItem[]; listing: GoogleListing; writerPrice: number | null };

export type Panel =
  | { link: "reading"; next: null; edits: null }
  | { link: "error"; code: string; next: null; edits: null }
  | { link: MissingLink["kind"]; next: MissingLink | null; edits: null }
  | { link: "on"; next: null; edits: null }
  | { link: "on"; next: BoardStep; edits: Edits };

function stepAt(board: Board): BoardStep {
  const [item] = board.gaps;
  if (item) return { kind: "fix", item };
  return { kind: Object.values(board.fields).some(isUnread) ? "read" : "done" };
}

function editsOf(listing: GoogleListing, contactRead: boolean, writerPrice: number | null): Edits {
  const items: EditableItem[] = listing.canServices ? ["descricao", "horario", "servicos"] : ["descricao", "horario"];
  if (!contactRead) return { items, listing, writerPrice: null };
  return { items: [...items, "telefone", "site", "endereco", "atributos"], listing, writerPrice };
}

export function panelOf({ board, link, live, canEdit, writerPrice }: { board: Board; link: GoogleLink; live: LiveGoogle; canEdit: boolean; writerPrice: number | null }): Panel {
  if (link.kind === "error") return { link: "error", code: link.code, next: null, edits: null };
  if (link.kind !== "on") return { link: link.kind, next: canEdit ? link : null, edits: null };
  if (!canEdit || !live.listing) return { link: "on", next: null, edits: null };
  return { link: "on", next: stepAt(board), edits: editsOf(live.listing, live.fields !== null, writerPrice) };
}

export const GOOGLE = "https://business.google.com/";
const FIXED_AT: Partial<Record<IdItem, string>> = { categoria: "#categories", reivindicado: GOOGLE, capa: GOOGLE, fotos: GOOGLE };

export function hrefOf(step: NextStep): string | null {
  if (step.kind === "fix") return FIXED_AT[step.item] ?? null;
  if (step.kind === "done") return null;
  if (step.kind === "read") return "/app/health";
  return "oauth" in step && step.oauth ? "/api/app/connect/google-empresa" : "/app/connections";
}
