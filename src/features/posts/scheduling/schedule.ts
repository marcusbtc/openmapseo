import { dirPosts, readScheduleFrom, storeScheduleIn } from "../archive";
import { apply, type PostSchedule, type Command, type PostError } from "../model";
import { EVERY_POST, mayChange, type PostReach } from "../post-scope";
import { dropStaleSchedules } from "./schedule-store";

const EMPTY_SCHEDULE: PostSchedule = { posts: [] };

export type ScheduleFailure = { ok: false; error: "ilegivel" | "conta" };

const queues = new Map<string, Promise<unknown>>();

export async function serialized<T>(accountId: string, run: () => Promise<T>): Promise<T> {
  const previous = queues.get(accountId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(run);
  const settled = current.catch(() => undefined);
  queues.set(accountId, settled);
  try {
    return await current;
  } finally {
    if (queues.get(accountId) === settled) queues.delete(accountId);
  }
}

export async function readAccountSchedule(accountId: string): Promise<{ ok: true; schedule: PostSchedule } | ScheduleFailure> {
  const reading = await readScheduleFrom(dirPosts(), accountId);
  if (reading.ok) return reading;
  if (reading.error === "ausente") return { ok: true, schedule: EMPTY_SCHEDULE };
  return { ok: false, error: reading.error };
}

export async function storeAccountSchedule(accountId: string, schedule: PostSchedule): Promise<void> {
  await storeScheduleIn(dirPosts(), accountId, schedule);
  await dropStaleSchedules(accountId, schedule);
}

export async function changeAccountScheduleWith(accountId: string, change: (schedule: PostSchedule) => PostSchedule | null): Promise<PostSchedule | null> {
  return serialized(accountId, async () => {
    const reading = await readAccountSchedule(accountId);
    if (!reading.ok) return null;
    const next = change(reading.schedule);
    if (!next) return null;
    await storeAccountSchedule(accountId, next);
    return next;
  });
}

export async function changeAccountSchedule(accountId: string, command: Command, reach: PostReach = EVERY_POST): Promise<{ ok: true; schedule: PostSchedule } | PostError | ScheduleFailure> {
  return serialized(accountId, async () => {
    const reading = await readAccountSchedule(accountId);
    if (!reading.ok) return reading;
    if (!mayChange(reading.schedule, command, reach)) return { ok: false, error: "fora" };
    const changed = apply(reading.schedule, command);
    if (!changed.ok) return changed;
    await storeAccountSchedule(accountId, changed.schedule);
    return changed;
  });
}
