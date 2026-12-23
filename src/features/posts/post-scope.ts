import type { Agenda, Command, Post } from "./model";

export function postVisible(post: Pick<Post, "profileId">, allowed: readonly string[] | null): boolean {
  return !allowed || !post.profileId || allowed.includes(post.profileId);
}

export function visibleAgenda(agenda: Agenda, allowed: readonly string[] | null): Agenda {
  return allowed ? { ...agenda, posts: agenda.posts.filter((post) => postVisible(post, allowed)) } : agenda;
}

export function mayChange(stored: Agenda, command: Command, allowed: readonly string[] | null): boolean {
  if (!allowed || command.tipo === "fuso") return true;
  const post = stored.posts.find((item) => item.id === command.id);
  if (post && !postVisible(post, allowed)) return false;
  return command.tipo !== "criar" || postVisible(command, allowed);
}

export function onlyPosts<T>(byPost: Record<string, T>, agenda: Agenda): Record<string, T> {
  const ids = new Set(agenda.posts.map((post) => post.id));
  return Object.fromEntries(Object.entries(byPost).filter(([id]) => ids.has(id)));
}
