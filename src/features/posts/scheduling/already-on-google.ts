import "server-only";

import type { GooglePost } from "@/platform/google-business/local-posts";
import { MAX_POSTS_PER_PAGE } from "@/platform/google-business/local-posts-api";
import { editState } from "@/platform/google-business/posts";

import { dirPosts } from "../archive";
import { googleTextOf } from "../ai-writer";
import type { Post } from "../model";
import { readPublications } from "../published";

export const STOPPED = "interrompido";
const NO_ANSWER = ["indisponivel", STOPPED];

export type ListGooglePosts = (accountId: string, language: string, location: string) => Promise<GooglePost[] | null>;

export type EarlierAttempt = { known: false } | { known: true; post: GooglePost | null };

export function mayBeOnGoogle(errorCode: string | null | undefined): errorCode is string {
  return Boolean(errorCode && NO_ANSWER.includes(errorCode));
}

export async function listWithGoogle(accountId: string, language: string, location: string): Promise<GooglePost[] | null> {
  const state = await editState(accountId, language, location, MAX_POSTS_PER_PAGE);
  return state.tipo === "conectado" ? state.postagens : null;
}

const words = (text: string) => text.replace(/\s+/g, " ").trim();

export async function earlierAttempt(list: ListGooglePosts, row: { accountId: string; language: string; createdAt: Date }, post: Post, location: string): Promise<EarlierAttempt> {
  const posts = await list(row.accountId, row.language, location);
  if (!posts) return { known: false };
  const taken = new Set(Object.values(await readPublications(dirPosts(), row.accountId)).map((publication) => publication.googleName));
  const text = words(googleTextOf(post));
  const isOurs = (item: GooglePost) => !taken.has(item.name) && words(item.texto) === text && item.criadaEm !== null && Date.parse(item.criadaEm) >= row.createdAt.getTime();
  return { known: true, post: posts.find(isOurs) ?? null };
}
