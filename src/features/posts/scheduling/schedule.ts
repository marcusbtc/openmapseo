import { dirPosts, readScheduleFrom, storeScheduleIn } from "../archive";
import { apply, type Agenda, type Command, type PostError } from "../model";
import { EVERY_POST, mayChange, type PostReach } from "../post-scope";
import { dropStaleSchedules } from "./schedule-store";

const EMPTY_SCHEDULE: Agenda = { posts: [] };

export type ScheduleFailure = { ok: false; erro: "ilegivel" | "conta" };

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

export async function readAccountSchedule(accountId: string): Promise<{ ok: true; agenda: Agenda } | ScheduleFailure> {
  const reading = await readScheduleFrom(dirPosts(), accountId);
  if (reading.ok) return reading;
  if (reading.erro === "ausente") return { ok: true, agenda: EMPTY_SCHEDULE };
  return { ok: false, erro: reading.erro };
}

export async function storeAccountSchedule(accountId: string, agenda: Agenda): Promise<void> {
  await storeScheduleIn(dirPosts(), accountId, agenda);
  await dropStaleSchedules(accountId, agenda);
}

export async function changeAccountScheduleWith(accountId: string, change: (agenda: Agenda) => Agenda | null): Promise<Agenda | null> {
  return serialized(accountId, async () => {
    const reading = await readAccountSchedule(accountId);
    if (!reading.ok) return null;
    const next = change(reading.agenda);
    if (!next) return null;
    await storeAccountSchedule(accountId, next);
    return next;
  });
}

export async function changeAccountSchedule(accountId: string, command: Command, reach: PostReach = EVERY_POST): Promise<{ ok: true; agenda: Agenda } | PostError | ScheduleFailure> {
  return serialized(accountId, async () => {
    const reading = await readAccountSchedule(accountId);
    if (!reading.ok) return reading;
    if (!mayChange(reading.agenda, command, reach)) return { ok: false, erro: "fora" };
    const changed = apply(reading.agenda, command);
    if (!changed.ok) return changed;
    await storeAccountSchedule(accountId, changed.agenda);
    return changed;
  });
}
