import type { Agenda, Post } from "./model";

export function postVisible(post: Pick<Post, "profileId">, allowed: readonly string[] | null): boolean {
  return !allowed || !post.profileId || allowed.includes(post.profileId);
}

export function visibleAgenda(agenda: Agenda, allowed: readonly string[] | null): Agenda {
  return allowed ? { ...agenda, posts: agenda.posts.filter((post) => postVisible(post, allowed)) } : agenda;
}

export function keepHiddenPosts(stored: Agenda, incoming: Agenda, allowed: readonly string[] | null): Agenda {
  if (!allowed) return incoming;
  const hidden = stored.posts.filter((post) => !postVisible(post, allowed));
  const hiddenIds = new Set(hidden.map((post) => post.id));
  const before = new Map(stored.posts.map((post) => [post.id, post]));
  const kept = incoming.posts.flatMap((post) => {
    if (hiddenIds.has(post.id)) return [];
    if (postVisible(post, allowed)) return [post];
    const previous = before.get(post.id);
    return previous ? [previous] : [];
  });
  return { ...incoming, posts: [...kept, ...hidden] };
}

export function onlyPosts<T>(byPost: Record<string, T>, agenda: Agenda): Record<string, T> {
  const ids = new Set(agenda.posts.map((post) => post.id));
  return Object.fromEntries(Object.entries(byPost).filter(([id]) => ids.has(id)));
}
