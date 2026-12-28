"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { docsHref } from "@/platform/public-site/links";
import { CopyButton } from "@/ui/app/copy-button";
import { useWork } from "@/ui/state/use-work";

import { createFeedTokenAction, revokeFeedTokenAction } from "./actions";

export type FeedPanelProps = {
  canEdit: boolean;
  base: string;
  tables: readonly string[];
  active: { prefix: string; createdAt: string; lastUsedAt: string | null } | null;
  dates: { created: string | null; lastUsed: string | null };
};

export function DataFeedPanel({ canEdit, base, tables, active, dates }: FeedPanelProps) {
  const t = useTranslations("app.dataFeed");
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useWork();

  const create = () =>
    begin(async () => {
      setError(null);
      if (active && !window.confirm(t("rotateConfirm"))) return;
      const r = await createFeedTokenAction().catch(() => ({ ok: false as const, code: "failed" }));
      if (!r.ok) return setError(t(r.code === "role" ? "errorRole" : "errorFailed"));
      setToken(r.token);
      router.refresh();
    });

  const revoke = () =>
    begin(async () => {
      setError(null);
      if (!window.confirm(t("revokeConfirm"))) return;
      const r = await revokeFeedTokenAction().catch(() => ({ ok: false }));
      if (!r.ok) return setError(t("errorFailed"));
      setToken(null);
      router.refresh();
    });

  const url = (table: string) => `${base}/api/feed/${table}.csv?token=${token ?? t("tokenPlaceholder")}`;

  return (
    <section className="oml-card" aria-labelledby="data-feed-title" data-data-feed="">
      <div className="oml-row oml-sp">
        <h2 className="oml-h2" id="data-feed-title">
          {t("title")}
        </h2>
        <Link prefetch={false} className="oml-btn3 oml-sm" href={docsHref("/docs/looker-studio")}>
          {t("docs")}
        </Link>
      </div>
      <p className="oml-s df-lede">{t("lede")}</p>
      <p className="oml-p" data-feed-status="">
        {active ? t("active", { prefix: active.prefix, created: dates.created ?? "", used: dates.lastUsed ?? t("never") }) : t("none")}
      </p>
      {token ? (
        <div className="oml-notice df-token" data-tone="warn" role="status">
          <p className="oml-p">{t("shownOnce")}</p>
          <code className="oml-mono df-code" data-feed-token="">
            {token}
          </code>
          <CopyButton text={token} label={t("copyToken")} />
        </div>
      ) : null}
      {active || token ? (
        <details key={token ?? "saved"} className="oml-fold oml-fold-line" open={token !== null}>
          <summary>{t("links", { n: tables.length })}</summary>
          <ul className="oml-col df-urls">
            {tables.map((table) => (
              <li key={table} className="oml-row oml-sp df-url">
                <span className="oml-col df-url-text">
                  <span className="oml-lb">{t(`table.${table}`)}</span>
                  <code className="oml-mono df-code">{url(table)}</code>
                </span>
                {token ? <CopyButton text={`=IMPORTDATA("${url(table)}")`} label={t("copyFormula")} /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {error ? (
        <p className="oml-s oml-bad" role="alert">
          {error}
        </p>
      ) : null}
      {canEdit ? (
        <div className="oml-row df-actions">
          <button type="button" className="oml-btn2 oml-sm" onClick={create} disabled={pending} aria-busy={pending} data-feed-create="">
            {active ? t("rotate") : t("create")}
          </button>
          {active ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={revoke} disabled={pending} data-feed-revoke="">
              {t("revoke")}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="oml-s">{t("ownerOnly")}</p>
      )}
    </section>
  );
}
