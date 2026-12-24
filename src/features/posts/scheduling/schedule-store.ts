import "server-only";

import { db } from "@/platform/db/db";

import type { Agenda } from "../model";
import { isScheduleState, type ScheduleView } from "../schedule-rules";

export const RELEASABLE = ["scheduled", "failed", "published", "paused"];

type Row = {
  postId: string;
  status: string;
  publishAt: Date;
  nextAttemptAt: Date;
  localDay: string;
  localTime: string;
  timeZone: string;
  attempts: number;
  errorCode: string | null;
  errorText: string | null;
  googleName: string | null;
  publishedAt: Date | null;
};

export function scheduleView(row: Row): ScheduleView | null {
  if (!isScheduleState(row.status)) return null;
  return {
    state: row.status,
    publishAt: row.publishAt.toISOString(),
    nextAttemptAt: row.nextAttemptAt.toISOString(),
    localDay: row.localDay,
    localTime: row.localTime,
    timeZone: row.timeZone,
    attempts: row.attempts,
    errorCode: row.errorCode,
    errorText: row.errorText,
    googleName: row.googleName,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

export async function readSchedules(accountId: string, postIds: readonly string[] | null): Promise<Record<string, ScheduleView>> {
  const rows = await db.scheduledPost.findMany({ where: { accountId, ...(postIds ? { postId: { in: [...postIds] } } : {}) } });
  const views: Record<string, ScheduleView> = {};
  for (const row of rows) {
    const view = scheduleView(row);
    if (view) views[row.postId] = view;
  }
  return views;
}

export async function dropStaleSchedules(accountId: string, agenda: Agenda): Promise<number> {
  const approved = agenda.posts.filter((post) => post.fase === "aprovado").map((post) => post.id);
  const dropped = await db.scheduledPost.deleteMany({ where: { accountId, status: { in: RELEASABLE }, postId: { notIn: approved } } });
  return dropped.count;
}
