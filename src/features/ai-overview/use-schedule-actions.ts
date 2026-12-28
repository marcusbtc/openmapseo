"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ScheduleActionResult } from "./schedule-actions";
import { useWork } from "@/ui/state/use-work";

type Notice = { ok: boolean; text: string; balance?: boolean } | null;

export function useScheduleActions() {
  const t = useTranslations("app.aiOverview.schedule");
  const ta = useTranslations("app.aiOverview");
  const [confirm, setConfirm] = useState<"run" | "delete" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useWork();

  const explain = (r: ScheduleActionResult, done: string): Notice => {
    if (r.ok) return { ok: true, text: r.done !== undefined ? ta("done", { done: r.done, cited: r.cited ?? 0, credits: r.charged ?? 0 }) : done };
    if (r.code === "balance") return { ok: false, text: ta("errorBalance", { balance: r.balance ?? 0, cost: r.cost ?? 0 }), balance: true };
    if (r.code === "price") return { ok: false, text: ta("errorPrice", { cost: r.cost ?? 0 }) };
    return { ok: false, text: t(`errors.${r.code}`) };
  };
  const act = (run: () => Promise<ScheduleActionResult>, done: string) =>
    start(async () => {
      setConfirm(null);
      try {
        setNotice(explain(await run(), done));
      } catch {
        setNotice({ ok: false, text: t("errors.failed") });
      }
    });

  return { confirm, setConfirm, notice, pending, act };
}

export type ScheduleActions = ReturnType<typeof useScheduleActions>;
