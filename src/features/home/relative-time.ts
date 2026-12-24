export function relativeTime(locale: string, now: Date): (date: Date) => string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  return (date) => {
    const minutes = Math.round((date.getTime() - now.getTime()) / 60_000);
    if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
    if (Math.abs(minutes) < 60 * 24) return relative.format(Math.round(minutes / 60), "hour");
    return relative.format(Math.round(minutes / (60 * 24)), "day");
  };
}
