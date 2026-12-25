import type { AiPost } from "./ai-writer";
import type { Post, PostKind } from "./model";

export const KINDS: PostKind[] = ["novidade", "oferta", "evento"];
export const BUTTONS = ["nenhum", "ligar", "saber_mais", "reservar", "pedir"] as const;

export type Fields = {
  type: PostKind;
  title: string;
  text: string;
  day: string;
  ctaType: (typeof BUTTONS)[number];
  ctaUrl: string;
  imageUrl: string | null;
};

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `p${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function fieldsOf(post: Post | null, day: string): Fields {
  if (!post) return { type: "novidade", title: "", text: "", day: day, ctaType: "nenhum", ctaUrl: "", imageUrl: null };
  return {
    type: post.tipo,
    title: post.titulo,
    text: post.texto,
    day: post.dia,
    ctaType: post.cta.tipo,
    ctaUrl: post.cta.tipo === "saber_mais" || post.cta.tipo === "reservar" || post.cta.tipo === "pedir" ? post.cta.url : "",
    imageUrl: post.imageUrl ?? null,
  };
}

export function ctaFromFields(fields: Fields): { tipo: string; url?: string } {
  return fields.ctaType === "nenhum" || fields.ctaType === "ligar" ? { tipo: fields.ctaType } : { tipo: fields.ctaType, url: fields.ctaUrl };
}

export function fieldsFromAi(fields: Fields, draft: AiPost): Fields {
  return { ...fields, title: draft.titulo, text: draft.texto, ctaType: draft.cta.tipo, ctaUrl: "url" in draft.cta ? draft.cta.url : fields.ctaUrl };
}

export function sameFields(post: Post, fields: Fields): boolean {
  const current = fieldsOf(post, post.dia);
  return current.type === fields.type && current.title === fields.title && current.text === fields.text && current.day === fields.day && current.ctaType === fields.ctaType && current.ctaUrl === fields.ctaUrl && current.imageUrl === fields.imageUrl;
}
