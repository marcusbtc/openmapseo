import type { Agenda, Command, Post } from "./model";

export type PostReach = { allowed: readonly string[] | null; main: string | null };
export type PostHomes = { main: string | null; active: ReadonlySet<string> };

export const EVERY_POST: PostReach = { allowed: null, main: null };

export function postVisible(post: Pick<Post, "profileId">, { allowed, main }: PostReach): boolean {
  const business = post.profileId ?? main;
  return !allowed || business === null || allowed.includes(business);
}

export function visibleAgenda(agenda: Agenda, reach: PostReach): Agenda {
  return reach.allowed ? { ...agenda, posts: agenda.posts.filter((post) => postVisible(post, reach)) } : agenda;
}

export function agendaOfBusiness(agenda: Agenda, businessId: string | null, { main, active }: PostHomes): Agenda {
  if (!businessId) return agenda;
  const homeOf = (post: Post) => (post.profileId && active.has(post.profileId) ? post.profileId : main);
  return { ...agenda, posts: agenda.posts.filter((post) => homeOf(post) === businessId) };
}

export function mayChange(stored: Agenda, command: Command, reach: PostReach): boolean {
  if (!reach.allowed || command.tipo === "fuso") return true;
  const post = stored.posts.find((item) => item.id === command.id);
  if (post && !postVisible(post, reach)) return false;
  return command.tipo !== "criar" || postVisible(command, reach);
}

export function onlyPosts<T>(byPost: Record<string, T>, agenda: Agenda): Record<string, T> {
  const ids = new Set(agenda.posts.map((post) => post.id));
  return Object.fromEntries(Object.entries(byPost).filter(([id]) => ids.has(id)));
}
