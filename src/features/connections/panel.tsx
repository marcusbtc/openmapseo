"use client";

import { Building2, Check, KeyRound, RefreshCw, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition } from "react";

import { NotInUseNotice, notInUseCount } from "@/features/businesses/not-in-use";
import { BrandLogo, NETWORK_BRANDS } from "@/features/connections/brands";
import { CONNECTABLE_NETWORKS, networkCatalog, type ConnectableNetwork } from "@/features/connections/catalog";
import type { Translate } from "@/platform/i18n/translator";
import { TARGET_FOR_NETWORK } from "@/features/connections/oauth-targets";
import type { ConnectionResult, ConnectionSummary, ConnectionTestResult } from "@/features/connections/accounts";
import { HEALTH_STATE_ATTR, TokenGuide, tokenStatus } from "@/features/connections/token-guide";

type ConnectionActions = {
  connectNetwork: (form: FormData) => Promise<ConnectionResult>;
  disconnectNetwork: (network: ConnectableNetwork) => Promise<ConnectionResult>;
  testNetwork: (form: FormData) => Promise<ConnectionTestResult>;
};

type Props = {
  connections: ConnectionSummary[];
  canEdit: boolean;
  now: number;
  oauth: { networks: ConnectableNetwork[] };
  notice: { ok: boolean; message: string } | null;
  actions: ConnectionActions;
};

type PanelT = ReturnType<typeof useTranslations>;


const connectUrl = (target: string) => `/api/app/connect/${target}`;

const businessUse = (businesses: { total: number; usedItems: number }) => ({ listed: businesses.total, inUse: businesses.usedItems });

function timeAgo(iso: string, now: number, t: PanelT): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return t("timeNow");
  if (minutes < 60) return t("timeMinAgo", { min: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("timeHoursAgo", { h: hours });
  const days = Math.floor(hours / 24);
  return days === 1 ? t("timeYesterday") : t("timeDaysAgo", { d: days });
}

function ResultIcon({ ok, size }: { ok: boolean; size: number }) {
  const Icon = ok ? Check : X;
  return <Icon size={size} strokeWidth={2.4} aria-hidden="true" />;
}

export function ConnectionsPanel(props: Props) {
  return (
    <div className="cx-connections">
      {props.notice ? (
        <p role="status" className="oml-notice" data-tone={props.notice.ok ? "ok" : "bad"}>
          <ResultIcon ok={props.notice.ok} size={15} />
          {props.notice.message}
        </p>
      ) : null}
      <NetworkCards {...props} />
    </div>
  );
}

function networkStatusLabel(health: ReturnType<typeof tokenStatus>, t: PanelT): string {
  if (health.health === "ok") return t("connectedNetwork");
  if (health.health === "expiring") return health.text;
  if (health.health === "broken") return t("tokenDropped");
  return t("notConnectedNetwork");
}

function CardSummary({ connection, now, t }: { connection: ConnectionSummary; now: number; t: PanelT }) {
  const businesses = connection.businesses;
  const parts = [
    businesses && businesses.total > 0 && notInUseCount(businessUse(businesses)) === 0 ? t("businessesInUse", { used: businesses.usedItems, total: businesses.total }) : null,
    connection.verifiedAt ? t("testPrefix", { when: timeAgo(connection.verifiedAt, now, t) }) : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <p className="cx-network-businesses" data-businesses="summary-card">
      {parts.join(" · ")}
    </p>
  );
}

const NETWORK_BADGE_ATTR: Record<ReturnType<typeof tokenStatus>["health"], string> = { ok: "in-use", expiring: "broken", broken: "broken", off: "off" };

function NetworkCards({ connections, canEdit, now, actions, oauth }: Props) {
  const t = useTranslations("app.telas.connectionsPanel");
  const settingsT = useTranslations("app.telas.settings");
  const networksT = useTranslations("app.redes");
  const guideT = useTranslations("app.guiaToken");
  const catalog = networkCatalog(networksT as unknown as Translate);
  const locale = useLocale();
  const [guideFor, setGuideFor] = useState<ConnectableNetwork | null>(null);
  const [result, setResult] = useState<{ network: ConnectableNetwork; result: ConnectionResult } | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState<ConnectableNetwork | null>(null);
  const [pending, startTransition] = useTransition();
  const byNetwork = new Map(connections.map((connection) => [connection.network, connection]));
  const toggleGuide = (network: ConnectableNetwork) => setGuideFor(guideFor === network ? null : network);

  function disconnect(network: ConnectableNetwork) {
    startTransition(async () => {
      const outcome = await actions.disconnectNetwork(network);
      setResult({ network, result: outcome });
      setConfirmDisconnect(null);
    });
  }

  return (
    <section className="oml-card cx-connections-section" aria-label={t("networks")}>
      <ul className="cx-networks-blocks">
        {CONNECTABLE_NETWORKS.map((network) => {
          const connection = byNetwork.get(network) ?? null;
          const info = catalog[network];
          const status = tokenStatus(connection, now, guideT as unknown as Translate, locale);
          const needsRenewal = status.health === "broken" || status.health === "expiring";
          const outcome = result?.network === network ? result.result : null;
          const usesOAuth = oauth.networks.includes(network);
          return (
            <li
              key={network}
              className="cx-network-block"
              data-state={HEALTH_STATE_ATTR[status.health === "expiring" ? "ok" : status.health]}
              data-brand={network.toLowerCase()}
            >
              <div className="cx-network-block-top">
                <span className="cx-network-logo">
                  <BrandLogo brand={NETWORK_BRANDS[network]} size={20} />
                </span>
                <div className="cx-network-who">
                  <h2 className="cx-network-name">{info.label}</h2>
                  {connection ? (
                    <p className="cx-network-account" data-businesses="login-email">
                      {connection.googleEmail ? t("loginAs", { email: connection.googleEmail }) : connection.accountName}
                    </p>
                  ) : null}
                </div>
                <span className="cx-rack-status" data-state={NETWORK_BADGE_ATTR[status.health]}>
                  {networkStatusLabel(status, t)}
                </span>
              </div>
              {connection ? <CardSummary connection={connection} now={now} t={t} /> : null}
              {connection?.businesses ? <NotInUseNotice use={businessUse(connection.businesses)} inline /> : null}
              <div className="cx-network-actions">
                {network === "GOOGLE_BUSINESS" && connection && status.health !== "broken" ? (
                  <Link className={status.health === "ok" ? "oml-btn oml-sm" : "oml-btn2 oml-sm"} href="/app/connections/businesses">
                    <Building2 size={14} strokeWidth={1.8} aria-hidden="true" />
                    <span>{t("manageBusinesses")}</span>
                  </Link>
                ) : null}
                {canEdit && usesOAuth ? (
                  <>
                    <a
                      className={(connection && status.health === "ok") || guideFor === network ? "oml-btn2 oml-sm" : "oml-btn oml-sm"}
                      href={connectUrl(TARGET_FOR_NETWORK[network])}
                    >
                      <RefreshCw size={14} strokeWidth={1.8} aria-hidden="true" />
                      <span>{!connection ? t("connectWith", { name: info.label }) : needsRenewal ? t("reconnect") : t("switchAccount")}</span>
                    </a>
                    <button type="button" className="oml-btn3 oml-sm" aria-expanded={guideFor === network} onClick={() => toggleGuide(network)}>
                      <KeyRound size={14} strokeWidth={1.8} aria-hidden="true" />
                      <span>{t("pasteToken")}</span>
                    </button>
                  </>
                ) : canEdit ? (
                  <button
                    type="button"
                    className={connection || guideFor === network ? "oml-btn2 oml-sm" : "oml-btn oml-sm"}
                    aria-expanded={guideFor === network}
                    onClick={() => toggleGuide(network)}
                  >
                    <KeyRound size={14} strokeWidth={1.8} aria-hidden="true" />
                    <span>{!connection ? t("connect") : needsRenewal ? t("renew") : t("switchToken")}</span>
                  </button>
                ) : null}
                {connection && canEdit ? (
                  confirmDisconnect === network ? (
                    <>
                      <button type="button" className="oml-btn oml-danger oml-sm" disabled={pending} onClick={() => disconnect(network)}>
                        {t("confirm")}
                      </button>
                      <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirmDisconnect(null)}>
                        {settingsT("cancel")}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="oml-btn3 oml-sm" aria-label={t("disconnectAria", { name: info.label })} onClick={() => setConfirmDisconnect(network)}>
                      <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )
                ) : null}
                {usesOAuth || canEdit ? null : (
                  <button type="button" className="oml-btn3 oml-sm" aria-expanded={guideFor === network} onClick={() => toggleGuide(network)}>
                    {t("howToGetToken")}
                  </button>
                )}
              </div>
              {outcome ? (
                <p role="status" className="oml-notice oml-inline" data-tone={outcome.ok ? "ok" : "bad"}>
                  {outcome.message}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {guideFor ? (
        <TokenGuide
          key={guideFor}
          network={guideFor}
          connection={byNetwork.get(guideFor) ?? null}
          canEdit={canEdit}
          now={now}
          test={actions.testNetwork}
          connect={actions.connectNetwork}
          close={() => setGuideFor(null)}
          onSaved={(saved) => setResult({ network: guideFor, result: saved })}
        />
      ) : null}
      {!canEdit ? <p className="oml-hint">{t("ownerOnlyNetworks")}</p> : null}
    </section>
  );
}
