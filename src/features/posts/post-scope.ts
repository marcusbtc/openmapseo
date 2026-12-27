import type { PostSchedule, Command, Post } from "./model";

export type PostReach = { allowed: readonly string[] | null; main: string | null };
export type PostHomes = { main: string | null; active: ReadonlySet<string> };

export const EVERY_POST: PostReach = { allowed: null, main: null };

export function postVisible(post: Pick<Post, "profileId">, { allowed, main }: PostReach): boolean {
  const business = post.profileId ?? main;
  return !allowed || business === null || allowed.includes(business);
}

export function visibleSchedule(schedule: PostSchedule, reach: PostReach): PostSchedule {
  return reach.allowed ? { ...schedule, posts: schedule.posts.filter((post) => postVisible(post, reach)) } : schedule;
}

export function scheduleOfBusiness(schedule: PostSchedule, businessId: string | null, { main, active }: PostHomes): PostSchedule {
  if (!businessId) return schedule;
  const homeOf = (post: Post) => (post.profileId && active.has(post.profileId) ? post.profileId : main);
  return { ...schedule, posts: schedule.posts.filter((post) => homeOf(post) === businessId) };
}

export function mayChange(stored: PostSchedule, command: Command, reach: PostReach): boolean {
  if (!reach.allowed || command.tipo === "fuso") return true;
  const post = stored.posts.find((item) => item.id === command.id);
  if (post && !postVisible(post, reach)) return false;
  return command.tipo !== "criar" || postVisible(command, reach);
}

export function onlyPosts<T>(byPost: Record<string, T>, schedule: PostSchedule): Record<string, T> {
  const ids = new Set(schedule.posts.map((post) => post.id));
  return Object.fromEntries(Object.entries(byPost).filter(([id]) => ids.has(id)));
}
