import type { getTranslations } from "next-intl/server";

import { ActionButton } from "@/features/alerts/action-button";
import { markReadAction } from "@/features/alerts/actions";
import type { AlertView } from "@/features/alerts/service";

type AlertTexts = Awaited<ReturnType<typeof getTranslations<"app.alerts">>>;

const SEVERITIES = ["critico", "alto", "info"] as const;
const SEVERITY_ATTR: Record<(typeof SEVERITIES)[number], string> = { critico: "critical", alto: "high", info: "info" };
const ALERT_KINDS = ["avaliacao_negativa", "avaliacao_nova", "ficha", "posicao", "suspensao", "recuperado", "campaign_balance", "post_failed", "protection"] as const;

const severityOf = (g: string) => ((SEVERITIES as readonly string[]).includes(g) ? (g as (typeof SEVERITIES)[number]) : "info");
const kindOf = (t: string) => ((ALERT_KINDS as readonly string[]).includes(t) ? (t as (typeof ALERT_KINDS)[number]) : null);

export function AlertList({ alerts, t, when }: { alerts: AlertView[]; t: AlertTexts; when: Intl.DateTimeFormat }) {
  const unread = alerts.filter((a) => !a.read).length;

  return (
    <section className="oml-card" aria-labelledby="al-lista">
      <div className="oml-row oml-sp">
        <h2 id="al-lista" className="oml-h2">
          {t("listTitle")} {unread ? <span className="oml-tag">{t("unread", { count: unread })}</span> : null}
        </h2>
        {unread ? <ActionButton acao={markReadAction} rotulo={t("markRead")} busy={t("marking")} variant="text" /> : null}
      </div>
      {alerts.length === 0 ? (
        <p className="oml-s">{t("empty")}</p>
      ) : (
        <ul className="st-list">
          {alerts.map((a) => {
            const g = severityOf(a.severity);
            const kind = kindOf(a.kind);
            return (
              <li key={a.id} className="oml-li al-item" data-severity={SEVERITY_ATTR[g]} data-read={a.read ? "yes" : "no"}>
                <span className="oml-col al-text">
                  <span className="oml-row al-badges">
                    <span className="oml-tag al-severity">{t(`severity.${g}`)}</span>
                    {kind ? <span className="oml-s">{t(`kind.${kind}`)}</span> : null}
                  </span>
                  <span className="al-title">{a.title}</span>
                  {typeof a.detail.text === "string" && a.detail.text ? <span className="oml-s al-quote hang-quote">“{a.detail.text}”</span> : null}
                  <span className="oml-hint">
                    {when.format(new Date(a.createdAt))} · {a.sentVia.length ? t("sentBy", { channels: a.sentVia.map((channel) => t(`channel.${channel}`)).join(", ") }) : t("onlyHere")}
                    {a.sendError ? <span className="oml-bad"> · {a.sendError}</span> : null}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
