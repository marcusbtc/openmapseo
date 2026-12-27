import type { Period } from "@/platform/google-business/listing";

import type { Field } from "./board";

export const isUnread = (field: Field<unknown>): boolean => field.state === "desconhecido";

export type WeekDay = { day: Period["day"]; bars: { start: number; end: number }[]; periods: Period[] };

const HOUR_MINUTES = 60;
const DAY_MINUTES = 24 * HOUR_MINUTES;
const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * HOUR_MINUTES + minutes;
};

export function weekOf(hours: readonly Period[], days: readonly Period["day"][]): WeekDay[] {
  const spans = hours.map((period) => {
    const start = minutesOf(period.opens);
    const closes = minutesOf(period.closes);
    return { period, start, end: closes <= start ? DAY_MINUTES : closes };
  });
  const first = Math.floor(Math.min(...spans.map((span) => span.start), DAY_MINUTES) / HOUR_MINUTES) * HOUR_MINUTES;
  const last = Math.ceil(Math.max(...spans.map((span) => span.end), 0) / HOUR_MINUTES) * HOUR_MINUTES;
  const share = (minute: number) => ((minute - first) / Math.max(1, last - first)) * 100;
  return days.map((day) => {
    const own = spans.filter((span) => span.period.day === day);
    return { day, periods: own.map((span) => span.period), bars: own.map((span) => ({ start: share(span.start), end: share(span.end) })) };
  });
}
