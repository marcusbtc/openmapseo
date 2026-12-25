"use client";

import { useLocale } from "next-intl";
import { useSyncExternalStore } from "react";

const nothing = () => () => {};
const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function SavedAt({ model, createdAt, until }: { model: string; createdAt: string; until: string }) {
  const locale = useLocale();
  const timeZone = useSyncExternalStore(nothing, localTimeZone, () => "UTC");
  const data = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: timeZone }).format(new Date(createdAt));
  const end = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: timeZone }).format(new Date(until));
  return (
    <p className="oml-s" data-engine-saved="" suppressHydrationWarning>
      {model.replace("{date}", data).replace("{to}", end)}
    </p>
  );
}
