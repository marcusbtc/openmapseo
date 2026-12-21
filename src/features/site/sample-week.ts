const FIRST_DAY = Date.UTC(2026, 11, 7);
const DAY = 86_400_000;
export const SAMPLE_CALENDAR_DAYS = 28;

export const SAMPLE_POSTS = [
  { date: 22, day: "dayA", title: "postA", state: "stateA", tone: "ok" },
  { date: 24, day: "dayB", title: "postB", state: "stateB", tone: "next" },
  { date: 26, day: "dayC", title: "postC", state: "stateC", tone: "wait" },
] as const;

export function sampleCalendar(locale: string) {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const days = Array.from({ length: SAMPLE_CALENDAR_DAYS }, (_, index) => {
    const day = new Date(FIRST_DAY + index * DAY);
    const inMonth = day.getUTCMonth() === 11;
    return { number: day.getUTCDate(), inMonth, post: inMonth ? SAMPLE_POSTS.find((post) => post.date === day.getUTCDate()) : undefined };
  });
  return {
    month: new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(FIRST_DAY),
    weekdays: Array.from({ length: 7 }, (_, index) => weekday.format(FIRST_DAY + index * DAY).replace(".", "")),
    days,
  };
}
