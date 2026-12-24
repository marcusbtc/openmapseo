import { shiftDay, weekOf } from "./calendar/calendar-views";
import type { Day, Post } from "./model";
import type { PostStatus } from "./schedule-rules";

export const WEEKS_AHEAD = 4;

export type PostWeek = { start: Day; end: Day; posts: Post[]; covered: boolean };
export type NextStep = "fix" | "first" | "connect" | "review" | "fill" | "write";

export type PostsOverview = {
  weeks: PostWeek[];
  covered: number;
  gaps: PostWeek[];
  stuck: Post[];
  ready: Post[];
  lastOut: Post | null;
  streak: number;
  step: NextStep;
};

type Input = { posts: readonly Post[]; statusFor: (post: Post) => PostStatus; today: string; connected: boolean };

const STUCK: readonly PostStatus[] = ["failed", "paused"];
const ON_ITS_WAY: readonly PostStatus[] = ["scheduled", "published"];

const byDay = (a: Post, b: Post) => a.dia.localeCompare(b.dia) || a.titulo.localeCompare(b.titulo, "en");

function streakOf(published: readonly Post[], today: string): number {
  const weeks = new Set(published.map((post) => weekOf(post.dia)[0]));
  const thisWeek = weekOf(today)[0];
  let week = weeks.has(thisWeek) ? thisWeek : shiftDay(thisWeek, -7);
  let count = 0;
  while (weeks.has(week)) {
    count += 1;
    week = shiftDay(week, -7);
  }
  return count;
}

function stepOf({ stuck, ready, gaps, weeks }: Pick<PostsOverview, "stuck" | "ready" | "gaps" | "weeks">, total: number, connected: boolean): NextStep {
  if (!total) return "first";
  if (!connected && (stuck.length || ready.length || weeks.some((week) => week.posts.length))) return "connect";
  if (stuck.length) return "fix";
  if (ready.length) return "review";
  return gaps.length ? "fill" : "write";
}

export function postsOverview({ posts, statusFor, today, connected }: Input): PostsOverview {
  const sorted = [...posts].sort(byDay);
  const thisWeek = weekOf(today)[0];
  const weeks = Array.from({ length: WEEKS_AHEAD }, (_, index): PostWeek => {
    const start = shiftDay(thisWeek, index * 7);
    const end = shiftDay(start, 6);
    const ofWeek = sorted.filter((post) => post.dia >= start && post.dia <= end);
    return { start, end, posts: ofWeek, covered: ofWeek.some((post) => ON_ITS_WAY.includes(statusFor(post))) };
  });
  const stuck = sorted.filter((post) => STUCK.includes(statusFor(post)));
  const ready = sorted.filter((post) => post.dia >= today && (statusFor(post) === "draft" || statusFor(post) === "approved"));
  const published = sorted.filter((post) => statusFor(post) === "published");
  const found = {
    weeks,
    covered: weeks.filter((week) => week.covered).length,
    gaps: weeks.filter((week) => !week.posts.length),
    stuck,
    ready,
    lastOut: published.at(-1) ?? null,
    streak: streakOf(published, today),
  };
  return { ...found, step: stepOf(found, posts.length, connected) };
}
