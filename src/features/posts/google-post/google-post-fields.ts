import type { CtaKind, Draft, GooglePost } from "@/platform/google-business/local-posts";

export type Fields = { text: string; cta: CtaKind | "none"; ctaUrl: string; image: string };

export type Phase =
  | { type: "lista"; notice?: { ok: boolean; text: string } }
  | { type: "editando"; target: string; fields: Fields; error?: string }
  | { type: "previa"; target: string; fields: Fields; draft: Draft; signature: string; error?: string };

export const EMPTY: Fields = { text: "", cta: "none", ctaUrl: "", image: "" };

export const fieldsOf = (p: GooglePost): Fields => ({ text: p.text, cta: p.cta ?? "none", ctaUrl: p.ctaUrl ?? "", image: p.image ?? "" });

export function withFields(phase: Phase, patch: Partial<Fields>): Phase {
  return phase.type === "editando" ? { ...phase, fields: { ...phase.fields, ...patch }, error: undefined } : phase;
}
