import { originalReviewText } from "@/platform/google-business/review-text";

import type { AutoSyncFrequency } from "../sync/auto-sync-model";

const HOUR_MS = 3_600_000;
const CRON_SLACK_MS = 10 * 60_000;

export const AUTO_REPLY_PER_RUN = 10;
export const AUTO_REPLY_MAX_AGE_DAYS = 7;
export const AUTO_REPLY_ATTEMPTS = 6;
export const AUTO_REPLY_MIN_STARS = 3;

export const AUTO_REPLY_REASONS = ["price_changed", "google_access", "ai_unavailable", "no_credits"] as const;
export type AutoReplyReason = (typeof AUTO_REPLY_REASONS)[number];

export const AUTO_REPLY_PROBLEMS = ["google_access", "ai_unavailable"] as const;
export type AutoReplyProblem = (typeof AUTO_REPLY_PROBLEMS)[number];

export type AutoReplyStatus =
  | { status: "off" }
  | { status: "on"; since: Date; credits: number }
  | { status: "blocked"; since: Date; credits: number; reason: AutoReplyReason };

export type StoredAutoReply = { status: string; enabledAt: Date; credits: number; problem: string | null };

export type AutoReplyConditions = { price: number; canPay: boolean; googleReady: boolean; aiReady: boolean };

function storedProblem(value: string | null): AutoReplyProblem | null {
  return AUTO_REPLY_PROBLEMS.find((problem) => problem === value) ?? null;
}

function blockedBy(setting: StoredAutoReply, now: AutoReplyConditions): AutoReplyReason | null {
  const problem = storedProblem(setting.problem);
  if (now.price > setting.credits) return "price_changed";
  if (!now.googleReady || problem === "google_access") return "google_access";
  if (!now.aiReady || problem === "ai_unavailable") return "ai_unavailable";
  if (!now.canPay) return "no_credits";
  return null;
}

export function autoReplyStatus(setting: StoredAutoReply | null, conditions: AutoReplyConditions): AutoReplyStatus {
  if (!setting || setting.status !== "on") return { status: "off" };
  const reason = blockedBy(setting, conditions);
  const base = { since: setting.enabledAt, credits: setting.credits };
  return reason ? { status: "blocked", reason, ...base } : { status: "on", ...base };
}

export const HELD_REASONS = ["text_refused", "turned_off", "answered", "google_refused", "ai_unavailable", "person", "review_changed", "too_late", "low_rating"] as const;
export type HeldReason = (typeof HELD_REASONS)[number];

export type AutoProgress =
  | { step: "none" }
  | { step: "working" }
  | { step: "published"; text: string; at: Date }
  | { step: "held"; reason: HeldReason; at: Date };

export type AutoRecord = { autoState: string | null; autoReason: string | null; autoText: string | null; autoAt: Date | null };

export function autoProgress(record: AutoRecord): AutoProgress {
  if (record.autoState === "working") return { step: "working" };
  if (record.autoState === "published" && record.autoText !== null && record.autoAt) return { step: "published", text: record.autoText, at: record.autoAt };
  const reason = HELD_REASONS.find((known) => known === record.autoReason);
  if (record.autoState === "held" && reason && record.autoAt) return { step: "held", reason, at: record.autoAt };
  return { step: "none" };
}

export function oldestAnswered(now: Date): Date {
  return new Date(now.getTime() - AUTO_REPLY_MAX_AGE_DAYS * 24 * HOUR_MS);
}

export function retryDelayMs(failures: number): number {
  return HOUR_MS * 2 ** Math.max(0, failures - 1) - CRON_SLACK_MS;
}

const RUN_EVERY_HOURS = 1;
const FETCH_HOURS: Record<Exclude<AutoSyncFrequency, "off">, number> = { every_6_hours: 6, daily: 24 };

export function replyWithinHours(frequency: AutoSyncFrequency): number | null {
  return frequency === "off" ? null : FETCH_HOURS[frequency] + RUN_EVERY_HOURS;
}

function squeezed(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function sameReply(a: string, b: string): boolean {
  return squeezed(a) === squeezed(b);
}

export type ReviewWords = { stars: number; text: string };

export function sameReview(a: ReviewWords, b: ReviewWords): boolean {
  return a.stars === b.stars && originalReviewText(a.text) === originalReviewText(b.text);
}
