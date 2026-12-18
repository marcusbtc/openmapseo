"use client";

import { useLocale } from "next-intl";
import { useSyncExternalStore } from "react";

const nothing = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const serverZone = () => "UTC";

const STYLES = {
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  date: { dateStyle: "medium" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

export function useBrowserZone(): string {
  return useSyncExternalStore(nothing, browserZone, serverZone);
}

export function LocalTime({ iso, style = "dateTime" }: { iso: string; style?: keyof typeof STYLES }) {
  const locale = useLocale();
  const timeZone = useBrowserZone();
  const text = new Intl.DateTimeFormat(locale, { ...STYLES[style], timeZone }).format(new Date(iso));
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
