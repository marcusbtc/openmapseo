"use client";

import { Mail, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { notInUseCount, type BusinessUse } from "@/features/businesses/not-in-use";
import { useListRefresh, type ListRefresh, type Notice } from "@/features/businesses/use-list-refresh";
import { failureReason } from "@/platform/google-business/account-failures";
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

type Account = AccountsCardData["accounts"][number];

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function failureText(account: Account, t: Translate): string | null {
  if (!account.error) return null;
  return `${sentence(failureReason(account.error, t))} · ${account.readAt ? t("accountLastRead", { date: account.readAt }) : t("accountNeverRead")}`;
}

export function issueCount(data: AccountsCardData): number {
  return data.invitations.length + data.accounts.filter((account) => account.error).length + (data.listError ? 1 : 0);
}

function FailureIcon() {
  return (
    <span className="biz-issue-icon" data-tone="bad" aria-hidden="true">
      <TriangleAlert size={16} strokeWidth={1.75} />
    </span>
  );
}

export function IssueList({ data }: { data: AccountsCardData }) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  if (issueCount(data) === 0) return null;
  return (
    <ul className="biz-issues" data-businesses="issues">
      {data.listError ? (
        <li className="biz-issue">
          <FailureIcon />
          <span className="biz-issue-text">
            <strong>{t("listFailedTitle")}</strong>
            <small className="oml-s">{sentence(failureReason(data.listError, t))}</small>
          </span>
        </li>
      ) : null}
      {data.accounts
        .filter((account) => account.error)
        .map((account) => (
          <li key={account.id} className="biz-issue">
            <FailureIcon />
            <span className="biz-issue-text">
              <strong>{t("accountFailed", { name: account.name })}</strong>
              <small className="oml-s">
                {failureText(account, t)}. {t("accountKept")}
              </small>
            </span>
          </li>
        ))}
      {data.invitations.map((invitation) => (
        <li key={invitation.name} className="biz-issue" data-invitation={invitation.name}>
          <span className="biz-issue-icon" data-tone="warn" aria-hidden="true">
            <Mail size={16} strokeWidth={1.75} />
          </span>
          <span className="biz-issue-text">
            <strong>{t("invitationTitle", { name: invitation.targetName })}</strong>
            <small className="oml-s">{[invitation.address, t("invitationPending")].filter(Boolean).join(" · ")}</small>
          </span>
          <a className="oml-btn2 oml-sm" href={GOOGLE_INVITATIONS_URL} target="_blank" rel="noopener noreferrer">
            {t("invitationAccept")}
          </a>
        </li>
      ))}
    </ul>
  );
}

function AccountLine({ account, t }: { account: Account; t: Translate }) {
  const state = failureText(account, t) ?? (account.count === 0 ? t("accountNone") : t("accountUse", { inUse: account.inUse, notInUse: notInUseCount(account) }));
  return (
    <li className="biz-acc-line" data-google-account={account.id} data-state={account.error ? "error" : "ok"}>
      <span className="biz-acc-text">
        <strong>{account.name}</strong>
        <small className="oml-s">
          {t(`type.${account.type}`)}
          {account.shared > 0 ? ` · ${t("accountShared", { n: account.shared })}` : ""}
        </small>
      </span>
      <span className={account.error ? "oml-s oml-bad" : "oml-s"}>{state}</span>
    </li>
  );
}

export function MissingBusiness({ data, listHref }: { data: AccountsCardData; listHref: string }) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  const notInUse = notInUseCount(data.totals);
  return (
    <details className="oml-fold oml-fold-line" data-businesses="reasons">
      <summary>{t("reasonsTitle")}</summary>
      <ul className="biz-acc-reasons">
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
      {data.accounts.length > 0 ? (
        <div>
          <h3 className="oml-h3">{t("accountsTitle")}</h3>
          <ul className="biz-acc-list">
            {data.accounts.map((account) => (
              <AccountLine key={account.id} account={account} t={t} />
            ))}
          </ul>
        </div>
      ) : null}
    </details>
  );
}

export function RefreshStatus({ notice, reconnectHref }: { notice: Notice | null; reconnectHref: string }) {
  const t = useTranslations("app.empresas");
  if (!notice) return null;
  return (
    <p role="status" className="oml-notice" data-tone={notice.tone}>
      <span>
        {notice.text}
        {notice.reconnect ? (
          <>
            {" "}
            <a href={reconnectHref}>{t("reconnect")}</a>
          </>
        ) : null}
      </span>
    </p>
  );
}

type Props = ListRefresh & { data: AccountsCardData; canEdit: boolean; expired: boolean; reconnectHref: string; listHref: string };

export function GoogleAccountsCard({ data, canEdit, expired, reconnectHref, listHref, ...list }: Props) {
  const t = useTranslations("app.empresas") as unknown as Translate;
  const { notice, auto, busy, run } = useListRefresh(list);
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
          <button type="button" className="oml-btn2 oml-sm" onClick={run} disabled={busy}>
            {busy ? t("refreshing") : t("refresh")}
          </button>
        ) : null}
      </div>
      <RefreshStatus notice={notice} reconnectHref={reconnectHref} />
      {expired ? null : <IssueList data={data} />}
      <MissingBusiness data={data} listHref={listHref} />
    </section>
  );
}
