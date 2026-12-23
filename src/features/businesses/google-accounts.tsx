"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";
import { NotInUseNotice, notInUseCount, type BusinessUse } from "@/features/businesses/not-in-use";
import { failedAccountsText, failureReason } from "@/platform/google-business/account-failures";
import type { AccountFailure } from "@/platform/google-business/locations-api";
import type { Translate } from "@/platform/i18n/translator";

export const GOOGLE_INVITATIONS_URL = "https://business.google.com/";

export type AccountsCardData = {
  email: string | null;
  listedAt: string | null;
  listError: AccountFailure | null;
  totals: BusinessUse;
  accounts: Array<{ id: string; name: string; type: string; count: number; shared: number; listed: number; inUse: number; readAt: string | null; error: AccountFailure | null }>;
  invitations: Array<{ name: string; targetName: string; address: string | null }>;
};

export type Notice = { tone: "ok" | "bad"; text: string; reconnect?: boolean };

type Props = {
  data: AccountsCardData;
  canEdit: boolean;
  expired: boolean;
  reconnectHref: string;
  listHref: string;
  showNotInUse: boolean;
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

function listSummary(data: AccountsCardData, t: Translate): Notice | null {
  const failed = data.accounts.filter((a) => a.error).map((a) => ({ nome: a.name, erro: a.error }));
  if (data.listError) return { tone: "bad", text: t("listFailed", { reason: failureReason(data.listError, t) }) };
  if (failed.length === 0) return null;
  const names = failedAccountsText(failed, t);
  return { tone: "bad", text: failed.length === data.accounts.length ? t("allFailed", { names }) : t("someFailed", { names }) };
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function AccountLine({ account, t }: { account: AccountsCardData["accounts"][number]; t: Translate }) {
  const state = account.error
    ? `${sentence(failureReason(account.error, t))} · ${account.readAt ? t("accountLastRead", { date: account.readAt }) : t("accountNeverRead")}`
    : account.count === 0
      ? t("accountNone")
      : t("accountUse", { inUse: account.inUse, notInUse: notInUseCount(account) });
  return (
    <li className="biz-acc-line" data-google-account={account.id} data-state={account.error ? "error" : "ok"}>
      <span className="biz-acc-text">
        <strong>{account.name}</strong>
        <small className="oml-s">
          {t(`type.${account.type}`)}
          {account.shared > 0 ? ` · ${t("accountShared", { n: account.shared })}` : ""}
        </small>
      </span>
      <span className={`oml-tag biz-acc-state${account.error ? " oml-bad" : ""}`}>{state}</span>
    </li>
  );
}

function Reasons({ totals, listHref, t }: { totals: BusinessUse; listHref: string; t: Translate }) {
  const notInUse = notInUseCount(totals);
  return (
    <details className="biz-acc-reasons" data-businesses="reasons">
      <summary>{t("reasonsTitle")}</summary>
      <ul>
        {notInUse > 0 ? (
          <li data-businesses="reason-not-in-use">
            {t("reasonNotInUse", { n: notInUse })} <Link href={listHref}>{t("chooseToUse")}</Link>
          </li>
        ) : null}
        <li>{t("reasonOtherLogin")}</li>
        <li>{t("reasonInvitation")}</li>
        <li>{t("reasonExpired")}</li>
        <li>{t("reasonNew")}</li>
      </ul>
    </details>
  );
}

export function GoogleAccountsCard({ data, canEdit, expired, reconnectHref, listHref, showNotInUse, stale, refresh, refreshStale }: Props) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();
  const [auto, startAuto] = useTransition();
  const started = useRef(false);
  const summary = listSummary(data, t);

  useEffect(() => {
    if (!stale || !canEdit || expired || started.current) return;
    started.current = true;
    startAuto(async () => {
      await refreshStale();
    });
  }, [stale, canEdit, expired, refreshStale]);

  function onRefresh() {
    start(async () => setNotice(refreshNotice(await refresh(), t)));
  }

  return (
    <section className="oml-card biz-acc" aria-labelledby="biz-acc-title" data-businesses="google-accounts">
      <div className="oml-row oml-sp">
        <div className="oml-col biz-acc-head">
          <h2 className="oml-h3" id="biz-acc-title" data-businesses="login-email">
            {data.email ? t("loginAs", { email: data.email }) : t("emailUnknown")}
          </h2>
          <span className="oml-s">{auto ? t("listReading") : data.listedAt ? t("readAt", { date: data.listedAt }) : t("listNeverRead")}</span>
        </div>
        {canEdit && !expired ? (
          <button type="button" className="oml-btn2 oml-sm" onClick={onRefresh} disabled={pending || auto}>
            {pending || auto ? t("refreshing") : t("refresh")}
          </button>
        ) : null}
      </div>
      {showNotInUse ? <NotInUseNotice use={data.totals} href={listHref} /> : null}
      {summary && !expired ? (
        <p className="oml-notice" data-tone={summary.tone} data-businesses="accounts-summary">
          {summary.text}
        </p>
      ) : null}
      {data.accounts.length > 0 || data.invitations.length > 0 ? (
        <>
          <h3 className="oml-s biz-acc-subtitle">{t("accountsTitle")}</h3>
          <ul className="biz-acc-list">
            {data.accounts.map((account) => (
              <AccountLine key={account.id} account={account} t={t} />
            ))}
            {data.invitations.map((invitation) => (
              <li key={invitation.name} className="biz-acc-line" data-invitation={invitation.name}>
                <span className="biz-acc-text">
                  <strong>{invitation.targetName}</strong>
                  <small className="oml-s">{[t("invitationKind"), invitation.address].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="oml-tag biz-acc-state" data-tone="warn">
                  {t("invitationPending")}
                </span>
                <a className="oml-btn3 oml-sm" href={GOOGLE_INVITATIONS_URL} target="_blank" rel="noopener noreferrer">
                  {t("invitationAccept")}
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {notice ? (
        <p role="status" className={`biz-oml-status ${notice.tone === "ok" ? "oml-ok" : "oml-bad"}`} data-type={notice.tone}>
          {notice.text}
          {notice.reconnect ? (
            <>
              {" · "}
              <a href={reconnectHref}>{t("reconnect")}</a>
            </>
          ) : null}
        </p>
      ) : null}
      <Reasons totals={data.totals} listHref={listHref} t={t} />
    </section>
  );
}
