import { dayOf, type Day, type Post } from "../model";
import type { ScheduleView } from "../schedule-rules";

export const CALENDAR_VIEWS = ["month", "week", "day", "list"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

export type PostsView = "calendario" | "escrever";

export const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export type DropTarget = { day: string; hour: number | null };
export type DropPlan = { kind: "move"; day: string } | { kind: "reschedule"; day: string; time: string };

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isCalendarView(value: unknown): value is CalendarView {
  return typeof value === "string" && (CALENDAR_VIEWS as readonly string[]).includes(value);
}

export function readView(value: unknown): CalendarView {
  return isCalendarView(value) ? value : "month";
}

function utc(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

function dayText(date: Date): Day {
  const text = date.toISOString().slice(0, 10);
  const day = dayOf(text);
  if (!day) throw new Error(`invalid day ${text}`);
  return day;
}

export function shiftDay(day: string, days: number): Day {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return dayText(date);
}

export function addMonth(month: string, n: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const data = new Date(Date.UTC(year, monthNumber - 1 + n, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function weekOf(day: string): Day[] {
  const start = shiftDay(day, -utc(day).getUTCDay());
  return Array.from({ length: 7 }, (_, index) => shiftDay(start, index));
}

export function calendarHref(view: CalendarView, day: string): string {
  const query = new URLSearchParams();
  query.set("mes", day.slice(0, 7));
  if (view !== "month") {
    query.set("view", view);
    query.set("day", day);
  }
  return `/app/posts?${query}`;
}

export function viewHref(view: PostsView, month: string, id: string | null): string {
  const q = new URLSearchParams();
  q.set("mes", month);
  if (view === "escrever") {
    q.set("ver", "escrever");
    if (id) q.set("id", id);
  }
  return `/app/posts?${q}`;
}

export function hourOf(time: string): number | null {
  const match = CLOCK.exec(time);
  return match ? Number(match[1]) : null;
}

export function timeAtHour(time: string, hour: number): string {
  const minutes = CLOCK.exec(time)?.[2] ?? "00";
  return `${String(hour).padStart(2, "0")}:${minutes}`;
}

function movableSchedule(post: Post, schedule: ScheduleView | null): schedule is ScheduleView {
  return post.fase === "aprovado" && schedule?.state === "scheduled";
}

export function dropPlan(post: Post, schedule: ScheduleView | null, target: DropTarget): DropPlan | null {
  if (!dayOf(target.day)) return null;
  if (post.fase === "rascunho") return target.day === post.dia ? null : { kind: "move", day: target.day };
  if (!movableSchedule(post, schedule)) return null;
  const time = target.hour === null ? schedule.localTime : timeAtHour(schedule.localTime, target.hour);
  if (target.day === post.dia && time === schedule.localTime) return null;
  return { kind: "reschedule", day: target.day, time };
}

export function nudgeTarget(post: Post, schedule: ScheduleView | null, key: string): DropTarget | null {
  if (key === "ArrowLeft" || key === "ArrowRight") return { day: shiftDay(post.dia, key === "ArrowLeft" ? -1 : 1), hour: movableSchedule(post, schedule) ? hourOf(schedule.localTime) : null };
  if (key !== "ArrowUp" && key !== "ArrowDown") return null;
  if (!movableSchedule(post, schedule)) return null;
  const hour = hourOf(schedule.localTime);
  if (hour === null) return null;
  const next = hour + (key === "ArrowUp" ? -1 : 1);
  return next < 0 || next > 23 ? null : { day: post.dia, hour: next };
}

export function shortDay(day: string, locale: string): string {
  const [year, month, d] = day.split("-").map(Number);
  if (!year || !month || !d) return day;
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(Date.UTC(year, month - 1, d)));
}

export function dayAndMonth(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short" }).format(utc(day));
}

export function weekdays(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2023, 0, 1 + index))));
}
