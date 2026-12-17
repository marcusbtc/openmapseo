"use client";

import { useLocale } from "next-intl";
import { useSyncExternalStore } from "react";

const nothing = () => () => {};
const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function SavedAt({ modelo, criadaEm, ate }: { modelo: string; criadaEm: string; ate: string }) {
  const locale = useLocale();
  const timeZone = useSyncExternalStore(nothing, localTimeZone, () => "UTC");
  const data = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: timeZone }).format(new Date(criadaEm));
  const end = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: timeZone }).format(new Date(ate));
  return (
    <p className="oml-s" data-engine-saved="" suppressHydrationWarning>
      {modelo.replace("{date}", data).replace("{to}", end)}
    </p>
  );
}
