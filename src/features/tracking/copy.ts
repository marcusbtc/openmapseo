import type { TrackingView } from "@/features/tracking/store";
import { runsPerMonth } from "@/features/tracking/model";

import type { ScheduleTexts } from "./schedule";
import { dateFormatter } from "@/platform/i18n/dates";

export type Translate = (key: string, values?: Record<string, string | number>) => string;


function scheduleDateTime(data: Date, locale: string): string {
  return dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(data);
}

const REASONS: Record<string, string> = {
  saldo: "statusBalance",
  sem_acesso: "statusNoAccess",
  api: "statusApi",
  nao_achou: "statusNotFound",
  outro_perfil: "statusNotFound",
  sem_perfil: "statusNoProfile",
};

function status(t: Translate, a: TrackingView | null, locale: string): string {
  if (!a || !a.active) return "";
  const parts = [t("next", { date: scheduleDateTime(a.nextAt, locale) })];
  if (a.lastAt) {
    const date = scheduleDateTime(a.lastAt, locale);
    parts.push(a.lastStatus === "ok" || !a.lastStatus ? t("last", { date }) : t("lastFailed", { date, reason: t(REASONS[a.lastStatus] ?? "statusOther") }));
  }
  return parts.join(" · ");
}

export function scheduleTexts(t: Translate, input: { lede: string; credits: number; charges?: boolean; current: TrackingView | null; locale: string }): ScheduleTexts {
  const { credits: credits } = input;
  const gratis = input.charges === false ? t("costExample") : null;
  return {
    title: t("title"),
    lede: input.lede,
    off: t("off"),
    weekly: t("weekly"),
    monthly: t("monthly"),
    weeklyCost: gratis ?? (credits > 0 ? t("costWeekly", { credits, month: credits * runsPerMonth("semanal") }) : null),
    monthlyCost: gratis ?? (credits > 0 ? t("costMonthly", { credits }) : null),
    status: status(t, input.current, input.locale),
    saving: t("saving"),
    saved: t("saved"),
    turnedOff: t("savedOff"),
    roleError: t("ownerOnly"),
    errorNoProfile: t("errorNoProfile"),
    error: t("error"),
    ownerOnly: t("ownerOnly"),
  };
}

export function currentChoice(a: TrackingView | null): "desligado" | "semanal" | "mensal" {
  return a && a.active ? a.frequency : "desligado";
}
