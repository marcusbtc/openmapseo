import type { getTranslations } from "next-intl/server";

import type { ButtonNames, TilePost } from "./post-tiles";
import type { PostView } from "@/features/engines/analyses";
import type { GooglePost } from "@/platform/google-business/local-posts";

export type PostTexts = Awaited<ReturnType<typeof getTranslations<"app.postAnalysis">>>;

export const WRITE_POST = "/app/posts?ver=escrever";
export const POSTS_ANCHOR = "posts";

export function dayFormatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
}

export function savedTile(post: PostView, index: number): TilePost {
  return { id: String(index), date: post.data, text: post.texto, button: post.cta === "none" ? null : post.cta, buttonUrl: post.ctaUrl, image: post.imagem, link: post.link, state: null };
}

export function googleTile(post: GooglePost, buttons: ButtonNames, states: Record<string, string>): TilePost {
  return {
    id: post.name,
    date: post.criadaEm,
    text: post.texto,
    button: post.cta ? buttons[post.cta] : null,
    buttonUrl: post.ctaUrl,
    image: post.imagem,
    link: post.link,
    state: post.estado && post.estado !== "LIVE" ? { name: states[post.estado] ?? post.estado, bad: post.estado === "REJECTED" } : null,
  };
}
