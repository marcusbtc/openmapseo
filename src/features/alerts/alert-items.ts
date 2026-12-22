import type { getTranslations } from "next-intl/server";

import type { AlertItemView } from "@/features/alerts/alerts-list";
import type { AlertView } from "@/features/alerts/service";

type AlertTexts = Awaited<ReturnType<typeof getTranslations<"app.alerts">>>;

const SEVERITIES = ["critico", "alto", "info"] as const;
const SEVERITY_ATTR: Record<(typeof SEVERITIES)[number], AlertItemView["severity"]> = { critico: "critical", alto: "high", info: "info" };
const ALERT_KINDS = ["avaliacao_negativa", "avaliacao_nova", "ficha", "posicao", "suspensao", "recuperado", "campaign_balance", "post_failed", "protection"] as const;

const severityOf = (g: string) => ((SEVERITIES as readonly string[]).includes(g) ? (g as (typeof SEVERITIES)[number]) : "info");
const kindOf = (t: string) => ((ALERT_KINDS as readonly string[]).includes(t) ? (t as (typeof ALERT_KINDS)[number]) : null);

export function alertItems(alerts: AlertView[], t: AlertTexts, when: Intl.DateTimeFormat): AlertItemView[] {
  return alerts.map((a) => {
    const g = severityOf(a.severity);
    const kind = kindOf(a.kind);
    return {
      id: a.id,
      severity: SEVERITY_ATTR[g],
      severityLabel: t(`severity.${g}`),
      kindLabel: kind ? t(`kind.${kind}`) : null,
      title: a.title,
      quote: typeof a.detail.text === "string" && a.detail.text ? a.detail.text : null,
      meta: `${when.format(new Date(a.createdAt))} · ${a.sentVia.length ? t("sentBy", { channels: a.sentVia.map((channel) => t(`channel.${channel}`)).join(", ") }) : t("onlyHere")}`,
      sendError: a.sendError ?? null,
      read: a.read,
    };
  });
}
