import "server-only";

import type { GooglePost } from "@/platform/google-business/local-posts";
import { MAX_POSTS_PER_PAGE } from "@/platform/google-business/local-posts-api";
import { editState } from "@/platform/google-business/posts";
import { db } from "@/platform/db/db";

import { dirPosts } from "../archive";
import { googleTextOf } from "../ai-writer";
import type { Post } from "../model";
import { otherGoogleNames } from "../published";

export const STOPPED = "interrompido";
const NO_ANSWER = ["indisponivel", STOPPED];

export type ListGooglePosts = (accountId: string, language: string, location: string | null) => Promise<GooglePost[] | null>;

export type EarlierAttempt = { known: false } | { known: true; post: GooglePost | null };

export function mayBeOnGoogle(errorCode: string | null | undefined): errorCode is string {
  return Boolean(errorCode && NO_ANSWER.includes(errorCode));
}

export async function listWithGoogle(accountId: string, language: string, location: string | null): Promise<GooglePost[] | null> {
  const state = await editState(accountId, language, location, MAX_POSTS_PER_PAGE);
  return state.type === "conectado" ? state.posts : null;
}

const words = (text: string) => text.replace(/\s+/g, " ").trim();

export async function earlierAttempt(list: ListGooglePosts, row: { accountId: string; postId: string; language: string; createdAt: Date }, post: Post, location: string | null): Promise<EarlierAttempt> {
  const posts = await list(row.accountId, row.language, location);
  if (!posts) return { known: false };
  const taken = await otherGoogleNames(dirPosts(), row.accountId, row.postId);
  const text = words(googleTextOf(post));
  const isOurs = (item: GooglePost) => !taken.has(item.name) && words(item.text) === text && item.createdAt !== null && Date.parse(item.createdAt) >= row.createdAt.getTime();
  return { known: true, post: posts.find(isOurs) ?? null };
}

export async function earlierScheduledAttempt(accountId: string, post: Post, location: string | null): Promise<EarlierAttempt> {
  const row = await db.scheduledPost.findUnique({ where: { accountId_postId: { accountId, postId: post.id } } });
  return row && mayBeOnGoogle(row.errorCode) ? earlierAttempt(listWithGoogle, row, post, location) : { known: true, post: null };
}
