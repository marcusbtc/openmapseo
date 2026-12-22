import type { AiPost } from "./ai-writer";
import type { Post, PostKind } from "./model";

export const KINDS: PostKind[] = ["novidade", "oferta", "evento"];
export const BUTTONS = ["nenhum", "ligar", "saber_mais", "reservar", "pedir"] as const;

export type Fields = {
  tipo: PostKind;
  titulo: string;
  texto: string;
  dia: string;
  ctaType: (typeof BUTTONS)[number];
  ctaUrl: string;
  imageUrl: string | null;
};

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `p${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function fieldsOf(post: Post | null, day: string): Fields {
  if (!post) return { tipo: "novidade", titulo: "", texto: "", dia: day, ctaType: "nenhum", ctaUrl: "", imageUrl: null };
  return {
    tipo: post.tipo,
    titulo: post.titulo,
    texto: post.texto,
    dia: post.dia,
    ctaType: post.cta.tipo,
    ctaUrl: post.cta.tipo === "saber_mais" || post.cta.tipo === "reservar" || post.cta.tipo === "pedir" ? post.cta.url : "",
    imageUrl: post.imageUrl ?? null,
  };
}

export function ctaFromFields(fields: Fields): { tipo: string; url?: string } {
  return fields.ctaType === "nenhum" || fields.ctaType === "ligar" ? { tipo: fields.ctaType } : { tipo: fields.ctaType, url: fields.ctaUrl };
}

export function fieldsFromAi(fields: Fields, draft: AiPost): Fields {
  return { ...fields, titulo: draft.titulo, texto: draft.texto, ctaType: draft.cta.tipo, ctaUrl: "url" in draft.cta ? draft.cta.url : fields.ctaUrl };
}

export function sameFields(post: Post, fields: Fields): boolean {
  const current = fieldsOf(post, post.dia);
  return current.tipo === fields.tipo && current.titulo === fields.titulo && current.texto === fields.texto && current.dia === fields.dia && current.ctaType === fields.ctaType && current.ctaUrl === fields.ctaUrl && current.imageUrl === fields.imageUrl;
}
