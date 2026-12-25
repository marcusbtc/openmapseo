"use client";

import { Check, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";

import { IssueList, issueCount, MissingBusiness, RefreshStatus, type AccountsCardData } from "@/features/businesses/google-accounts";
import { BUSINESS_LIST_HREF } from "@/features/businesses/not-in-use";
import { useListRefresh, type ListRefresh } from "@/features/businesses/use-list-refresh";
import type { ConnectionResult, ConnectionSummary, ConnectionTestResult } from "@/features/connections/accounts";
import type { ConnectableNetwork } from "@/platform/google-connection/network";
import { GoogleHub } from "@/features/connections/google-hub";
import { hubState, type HubAccounts } from "@/features/connections/hub";
import { TARGET_FOR_NETWORK } from "@/platform/google-connection/oauth-targets";
import { TokenGuide, tokenStatus, type TokenHealth } from "@/features/connections/token-guide";
import type { Translate } from "@/platform/i18n/translator";

const NETWORK: ConnectableNetwork = "GOOGLE_BUSINESS";
const CONNECT_HREF = `/api/app/connect/${TARGET_FOR_NETWORK[NETWORK]}`;
const STATUS_TONE: Record<TokenHealth, "ok" | "warn" | "bad" | "off"> = { ok: "ok", expiring: "warn", broken: "bad", off: "off" };

type ConnectionActions = {
  connectNetwork: (form: FormData) => Promise<ConnectionResult>;
  disconnectNetwork: (network: ConnectableNetwork) => Promise<ConnectionResult>;
  testNetwork: (form: FormData) => Promise<ConnectionTestResult>;
};

type Props = {
  connection: ConnectionSummary | null;
  google: AccountsCardData | null;
  accounts: HubAccounts;
  list: ListRefresh;
  canEdit: boolean;
  now: number;
  oauth: boolean;
  notice: ConnectionResult | null;
  actions: ConnectionActions;
  children?: ReactNode;
};

function ResultNotice({ result }: { result: ConnectionResult }) {
  const Icon = result.ok ? Check : X;
  return (
    <p role="status" className="oml-notice" data-tone={result.ok ? "ok" : "bad"}>
      <Icon size={15} strokeWidth={2.4} aria-hidden="true" />
      {result.message}
    </p>
  );
}

type OptionProps = { title: string; body: string; children: ReactNode };

function Option({ title, body, children }: OptionProps) {
  return (
    <li className="cn-option">
      <span className="cn-option-text">
        <strong>{title}</strong>
        <span className="oml-s">{body}</span>
      </span>
      {children}
    </li>
  );
}

export function ConnectionsPanel({ connection, google, accounts, list, canEdit, now, oauth, notice, actions, children }: Props) {
  const t = useTranslations("app.telas.connectionsPanel");
  const listT = useTranslations("app.empresas");
  const guideT = useTranslations("app.guiaToken");
  const locale = useLocale();
  const [guideOpen, setGuideOpen] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(notice);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const refresh = useListRefresh(list);
  const totals = google?.totals ?? { listed: 0, inUse: 0 };
  const { health, text } = tokenStatus(connection, now, guideT as unknown as Translate, locale);
  const state = hubState(connection && { broken: health === "broken" }, totals.listed);
  const mustConnect = state === "off" || state === "expired";
  const connectLabel = t(state === "off" ? "connect" : "reconnect");

  const disconnect = () =>
    startTransition(async () => {
      setResult(await actions.disconnectNetwork(NETWORK));
      setConfirming(false);
    });

  const connectAction = oauth ? (
    <a className="oml-btn" href={CONNECT_HREF}>
      {connectLabel}
    </a>
  ) : (
    <button type="button" className="oml-btn" aria-expanded={guideOpen} onClick={() => setGuideOpen(!guideOpen)}>
      {connectLabel}
    </button>
  );

  const listAction = (
    <>
      {state === "ready" ? (
        <Link className="oml-btn" href={BUSINESS_LIST_HREF}>
          {t(canEdit ? "chooseBusinesses" : "seeBusinesses")}
        </Link>
      ) : canEdit && oauth ? (
        <a className="oml-btn" href={CONNECT_HREF}>
          {t("switchAccount")}
        </a>
      ) : null}
      {canEdit ? (
        <button type="button" className="oml-btn2" onClick={refresh.run} disabled={refresh.busy}>
          {refresh.busy ? listT("refreshing") : listT("refresh")}
        </button>
      ) : null}
    </>
  );

  return (
    <div className="cn-connections">
      {result ? <ResultNotice result={result} /> : null}
      <GoogleHub
        state={state}
        status={state === "expired" ? t("expiredStatus") : text}
        tone={STATUS_TONE[health]}
        email={google?.email ?? null}
        read={refresh.auto ? listT("listReading") : google?.listedAt ? listT("readAt", { date: google.listedAt }) : listT("listNeverRead")}
        totals={totals}
        accounts={accounts}
      >
        {!mustConnect ? listAction : canEdit ? connectAction : <p className="cn-quiet">{t("ownerOnlyNetworks")}</p>}
      </GoogleHub>
      <RefreshStatus notice={refresh.notice} reconnectHref={oauth ? CONNECT_HREF : "/app/connections"} />

      {guideOpen ? (
        <TokenGuide
          network={NETWORK}
          connection={connection}
          canEdit={canEdit}
          now={now}
          test={actions.testNetwork}
          connect={actions.connectNetwork}
          close={() => setGuideOpen(false)}
          onSaved={setResult}
        />
      ) : null}

      {google && !mustConnect && issueCount(google) > 0 ? (
        <section className="oml-card" aria-labelledby="cn-issues">
          <h2 className="oml-h2" id="cn-issues">
            {t("issuesTitle")}
          </h2>
          <IssueList data={google} />
        </section>
      ) : null}

      {children}

      {canEdit && (connection || oauth) ? (
        <details className="oml-card oml-fold" data-google-options="">
          <summary>
            <span className="oml-h2">{t("optionsTitle")}</span>
          </summary>
          <ul className="cn-options">
            {connection && oauth ? (
              <Option title={t("switchAccount")} body={t("switchBody")}>
                <a className="oml-btn2 oml-sm" href={CONNECT_HREF}>
                  {t("switchAccount")}
                </a>
              </Option>
            ) : null}
            <Option title={t("pasteToken")} body={t("pasteBody")}>
              <button type="button" className="oml-btn2 oml-sm" aria-expanded={guideOpen} onClick={() => setGuideOpen(!guideOpen)}>
                {t("pasteToken")}
              </button>
            </Option>
            {connection ? (
              <Option title={t("disconnect")} body={t("disconnectBody")}>
                {confirming ? (
                  <span className="oml-row">
                    <button type="button" className="oml-btn oml-danger oml-sm" disabled={pending} onClick={disconnect}>
                      {t("disconnectNow")}
                    </button>
                    <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirming(false)}>
                      {t("cancel")}
                    </button>
                  </span>
                ) : (
                  <button type="button" className="oml-btn2 oml-sm" onClick={() => setConfirming(true)}>
                    {t("disconnect")}
                  </button>
                )}
              </Option>
            ) : null}
          </ul>
          {google ? <MissingBusiness data={google} listHref={BUSINESS_LIST_HREF} /> : null}
        </details>
      ) : null}
    </div>
  );
}
