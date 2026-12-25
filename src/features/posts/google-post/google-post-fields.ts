import type { CtaKind, Draft, GooglePost } from "@/platform/google-business/local-posts";

export type Fields = { texto: string; cta: CtaKind | "none"; ctaUrl: string; imagem: string };

export type Phase =
  | { type: "lista"; notice?: { ok: boolean; text: string } }
  | { type: "editando"; target: string; fields: Fields; error?: string }
  | { type: "previa"; target: string; fields: Fields; draft: Draft; signature: string; error?: string };

export const EMPTY: Fields = { texto: "", cta: "none", ctaUrl: "", imagem: "" };

export const fieldsOf = (p: GooglePost): Fields => ({ texto: p.texto, cta: p.cta ?? "none", ctaUrl: p.ctaUrl ?? "", imagem: p.imagem ?? "" });

export function withFields(phase: Phase, patch: Partial<Fields>): Phase {
  return phase.type === "editando" ? { ...phase, fields: { ...phase.fields, ...patch }, error: undefined } : phase;
}
