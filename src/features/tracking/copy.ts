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
  const parts = [t("next", { date: scheduleDateTime(a.proximaEm, locale) })];
  if (a.lastAt) {
    const date = scheduleDateTime(a.lastAt, locale);
    parts.push(a.lastStatus === "ok" || !a.lastStatus ? t("last", { date }) : t("lastFailed", { date, reason: t(REASONS[a.lastStatus] ?? "statusOther") }));
  }
  return parts.join(" · ");
}

export function scheduleTexts(t: Translate, input: { lede: string; creditos: number; cobra?: boolean; atual: TrackingView | null; locale: string }): ScheduleTexts {
  const { creditos: credits } = input;
  const gratis = input.cobra === false ? t("costExample") : null;
  return {
    titulo: t("title"),
    lede: input.lede,
    desligado: t("off"),
    semanal: t("weekly"),
    mensal: t("monthly"),
    weeklyCost: gratis ?? (credits > 0 ? t("costWeekly", { credits, month: credits * runsPerMonth("semanal") }) : null),
    monthlyCost: gratis ?? (credits > 0 ? t("costMonthly", { credits }) : null),
    situacao: status(t, input.atual, input.locale),
    saving: t("saving"),
    salvo: t("saved"),
    turnedOff: t("savedOff"),
    roleError: t("ownerOnly"),
    erroSemPerfil: t("errorNoProfile"),
    erro: t("error"),
    soDono: t("ownerOnly"),
  };
}

export function currentChoice(a: TrackingView | null): "desligado" | "semanal" | "mensal" {
  return a && a.active ? a.frequencia : "desligado";
}
