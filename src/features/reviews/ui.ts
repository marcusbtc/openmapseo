import type { Translate } from "@/features/health/types";
import { dateFormatter } from "@/platform/i18n/dates";

const ERROR_CODES: readonly string[] = ["fase", "saldo", "ia", "dono", "sem_google", "g_token", "g_permissao", "g_api_desligada", "g_limite", "g_recusado", "g_nao_encontrado", "g_indisponivel"];

export function errorKey(code: string | undefined): string | null {
  if (!code) return null;
  return ERROR_CODES.includes(code) ? `errors.${code}` : "errors.g_indisponivel";
}

export function changeNotice(t: Translate, created: number, changed: number): string {
  if (created && changed) return t("changeBoth", { created: t("changeNew", { n: created }), changed: t("changeChanged", { n: changed }) });
  return created ? t("changeNew", { n: created }) : t("changeChanged", { n: changed });
}

const DAY_MS = 24 * 60 * 60 * 1000;

function sentenceStart(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

export function whenLabel(createdAt: string, now: Date, locale: string): string {
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return "";
  const days = Math.floor((now.getTime() - t) / DAY_MS);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (days < 7) return sentenceStart(relative.format(-Math.max(days, 0), "day"), locale);
  if (days < 14) return sentenceStart(relative.format(-1, "week"), locale);
  return dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(t));
}
