import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { hostedAddress } from "@/platform/hosted/address";
import type { HostedState } from "@/platform/hosted/state";
import { PageHeader } from "@/ui/app/page-header";

export async function HostedMovementsNote() {
  const t = await getTranslations("app.hosted.credits");
  return (
    <p className="oml-notice" data-hosted-movements="">
      <span>
        {t("historyFree")}{" "}
        <a href={`${hostedAddress()}/app/credits`} target="_blank" rel="noreferrer">
          {t("history")}
        </a>
      </span>
    </p>
  );
}

export async function HostedCredits({ state, admin }: { state: HostedState; admin: boolean }) {
  const [t, card] = await Promise.all([getTranslations("app.hosted.credits"), getTranslations("app.hosted.card")]);
  const base = hostedAddress();
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <section className="oml-card" aria-label={t("title")}>
        <p className="oml-num" data-hosted-balance={state.balance}>
          {card("balance", { n: state.balance })}
        </p>
        {admin ? (
          <>
            {state.account ? <p className="oml-s">{[state.account.name, state.account.email].filter(Boolean).join(" · ")}</p> : null}
            <div className="oml-row">
              <a className="oml-btn" href={state.account?.buyUrl ?? `${base}/app/purchase`} target="_blank" rel="noreferrer">
                {t("buy")} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
              </a>
              <a className="oml-btn3" href={`${base}/app/credits`} target="_blank" rel="noreferrer">
                {t("history")} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
              </a>
            </div>
          </>
        ) : (
          <p className="oml-p">{t("askAdmin")}</p>
        )}
      </section>
    </div>
  );
}
