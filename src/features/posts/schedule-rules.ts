import type { Post } from "./model";

export const MAX_ATTEMPTS = 3;
export const CLAIM_MS = 5 * 60 * 1000;
const FIRST_BACKOFF_MS = 5 * 60 * 1000;
const BACKOFF_FACTOR = 3;
const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;
const RETRYABLE = new Set(["indisponivel", "limite"]);

export const SCHEDULE_STATES = ["scheduled", "publishing", "published", "failed", "paused"] as const;
export type ScheduleState = (typeof SCHEDULE_STATES)[number];

export const POST_STATUSES = ["draft", "approved", "scheduled", "published", "failed", "paused"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export type ScheduleView = {
  state: ScheduleState;
  publishAt: string;
  nextAttemptAt: string;
  localDay: string;
  localTime: string;
  timeZone: string;
  attempts: number;
  errorCode: string | null;
  errorText: string | null;
  googleName: string | null;
  publishedAt: string | null;
};

export type Publication = { at: string; googleName: string } | null;

export const BUSINESS_PAUSES = ["business_missing", "business_inactive", "business_unlinked", "business_choose"] as const;
export type BusinessPause = (typeof BUSINESS_PAUSES)[number];

export function isScheduleState(value: string): value is ScheduleState {
  return (SCHEDULE_STATES as readonly string[]).includes(value);
}

export function statusOf(post: Post, schedule: ScheduleView | null, publication: Publication): PostStatus {
  if (post.fase !== "aprovado") return "draft";
  if (schedule?.state === "published") return "published";
  if (schedule?.state === "failed") return "failed";
  if (schedule?.state === "paused") return "paused";
  if (schedule) return "scheduled";
  return publication ? "published" : "approved";
}

export function backoffMs(attempt: number): number {
  return FIRST_BACKOFF_MS * BACKOFF_FACTOR ** Math.max(0, attempt - 1);
}

export function isRetryable(code: string): boolean {
  return RETRYABLE.has(code);
}

export type FailureStep = { state: "scheduled"; nextAttemptAt: Date } | { state: "failed" };

export function afterFailure(attempts: number, code: string, now: Date): FailureStep {
  if (isRetryable(code) && attempts < MAX_ATTEMPTS) return { state: "scheduled", nextAttemptAt: new Date(now.getTime() + backoffMs(attempts)) };
  return { state: "failed" };
}

export type WhenProblem = "passado" | "longe";

export function checkWhen(publishAt: Date, now: Date): WhenProblem | null {
  if (publishAt.getTime() <= now.getTime() + 60_000) return "passado";
  if (publishAt.getTime() > now.getTime() + MAX_AHEAD_MS) return "longe";
  return null;
}
