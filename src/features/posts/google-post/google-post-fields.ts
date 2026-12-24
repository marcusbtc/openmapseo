import type { CtaKind, Draft, GooglePost } from "@/platform/google-business/local-posts";

export type Fields = { texto: string; cta: CtaKind | "none"; ctaUrl: string; imagem: string };

export type Phase =
  | { tipo: "lista"; aviso?: { ok: boolean; texto: string } }
  | { tipo: "editando"; alvo: string; campos: Fields; erro?: string }
  | { tipo: "previa"; alvo: string; campos: Fields; rascunho: Draft; assinatura: string; erro?: string };

export const EMPTY: Fields = { texto: "", cta: "none", ctaUrl: "", imagem: "" };

export const fieldsOf = (p: GooglePost): Fields => ({ texto: p.texto, cta: p.cta ?? "none", ctaUrl: p.ctaUrl ?? "", imagem: p.imagem ?? "" });

export function withFields(phase: Phase, patch: Partial<Fields>): Phase {
  return phase.tipo === "editando" ? { ...phase, campos: { ...phase.campos, ...patch }, erro: undefined } : phase;
}
