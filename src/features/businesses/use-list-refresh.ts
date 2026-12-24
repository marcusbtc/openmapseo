"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";
import type { Translate } from "@/platform/i18n/translator";

export type Notice = { tone: "ok" | "bad"; text: string; reconnect?: boolean };

export type ListRefresh = {
  stale: boolean;
  refresh: () => Promise<BusinessesResult>;
  refreshStale: () => Promise<BusinessesResult>;
};

export function refreshNotice(r: BusinessesResult, t: Translate): Notice {
  if (r.ok) return { tone: "ok", text: t("refreshed", { total: r.total ?? 0 }) };
  if (r.codigo === "espere") return { tone: "bad", text: t("refreshWait") };
  if (r.codigo === "expirado") return { tone: "bad", text: t("refreshExpired"), reconnect: true };
  return { tone: "bad", text: t("refreshFailed") };
}

export function useListRefresh({ stale, refresh, refreshStale }: ListRefresh) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();
  const [auto, startAuto] = useTransition();
  const started = useRef(false);

  useEffect(() => {
    if (!stale || started.current) return;
    started.current = true;
    startAuto(async () => {
      await refreshStale();
    });
  }, [stale, refreshStale]);

  const run = () => start(async () => setNotice(refreshNotice(await refresh(), t)));
  return { notice, auto, busy: pending || auto, run };
}
