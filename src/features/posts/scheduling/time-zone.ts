import { validTimeZone } from "../model";

export const FALLBACK_TIME_ZONE = "America/Sao_Paulo";

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isTimeZone = validTimeZone;

export function isClockTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

export type LocalParts = { day: string; time: string };

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;
  const created = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  formatters.set(timeZone, created);
  return created;
}

function wallClockMs(instant: Date, timeZone: string): number {
  const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(instant).map((part) => [part.type, part.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
}

export function localParts(instant: Date, timeZone: string): LocalParts {
  const wall = new Date(wallClockMs(instant, timeZone));
  const iso = wall.toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function zonedInstant(day: string, time: string, timeZone: string): Date | null {
  const dayMatch = DAY.exec(day);
  const timeMatch = TIME.exec(time);
  if (!dayMatch || !timeMatch || !isTimeZone(timeZone)) return null;
  const wanted = Date.UTC(Number(dayMatch[1]), Number(dayMatch[2]) - 1, Number(dayMatch[3]), Number(timeMatch[1]), Number(timeMatch[2]));
  const check = new Date(wanted);
  if (check.toISOString().slice(0, 10) !== day) return null;
  let guess = wanted;
  for (let step = 0; step < 3; step += 1) {
    const offset = wallClockMs(new Date(guess), timeZone) - guess;
    const next = wanted - offset;
    if (next === guess) break;
    guess = next;
  }
  const landed = localParts(new Date(guess), timeZone);
  if (landed.day === day && landed.time === time) return new Date(guess);
  const later = guess + 60 * 60 * 1000;
  return localParts(new Date(later), timeZone).day === day ? new Date(later) : new Date(guess);
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localParts(now, isTimeZone(timeZone) ? timeZone : FALLBACK_TIME_ZONE).day;
}

export function addDays(day: string, n: number): string {
  const match = DAY.exec(day);
  if (!match) return day;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + n)).toISOString().slice(0, 10);
}

export function weekdayOf(day: string): number {
  const match = DAY.exec(day);
  if (!match) return -1;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
}
