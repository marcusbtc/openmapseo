"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";
import type { Translate } from "@/platform/i18n/translator";
import { useWork } from "@/ui/state/use-work";

export type Notice = { tone: "ok" | "bad"; text: string; reconnect?: boolean };

export type ListRefresh = {
  stale: boolean;
  refresh: () => Promise<BusinessesResult>;
  refreshStale: () => Promise<BusinessesResult>;
};

export function refreshNotice(r: BusinessesResult, t: Translate): Notice {
  if (r.ok) return { tone: "ok", text: t("refreshed", { total: r.total ?? 0 }) };
  if (r.code === "espere") return { tone: "bad", text: t("refreshWait") };
  if (r.code === "expirado") return { tone: "bad", text: t("refreshExpired"), reconnect: true };
  return { tone: "bad", text: t("refreshFailed") };
}

export function useListRefresh({ stale, refresh, refreshStale }: ListRefresh) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useWork();
  const [auto, startAuto] = useWork();
  const started = useRef(false);

  useEffect(() => {
    if (!stale || started.current) return;
    started.current = true;
    startAuto(async () => {
      await refreshStale();
    });
  }, [stale, refreshStale, startAuto]);

  const run = () => start(async () => setNotice(refreshNotice(await refresh(), t)));
  return { notice, auto, busy: pending || auto, run };
}
