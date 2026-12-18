"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { deleteClientAction, revokeClientAction, shareClientAction, type ClientFormResult, type ClientLinkResult } from "./actions";
import { announceClientsChanged } from "./events";

type Notice = { tone: "ok" | "bad"; text: string } | null;

export function ClientLink({ clientId, initialUrl }: { clientId: string; initialUrl: string | null }) {
  const t = useTranslations("app.clients");
  const [url, setUrl] = useState(initialUrl);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<"revoke" | "delete" | null>(null);

  const apply = (result: ClientLinkResult, done: string) => {
    setAsking(null);
    if (!result.ok) return setNotice({ tone: "bad", text: t(`errors.${result.code}`) });
    setUrl(result.url);
    setNotice({ tone: "ok", text: done });
    announceClientsChanged();
  };
  const share = () => start(async () => apply(await shareClientAction(clientId), t("linkCreated")));
  const revoke = () => start(async () => apply(await revokeClientAction(clientId), t("linkRevoked")));
  const remove = () =>
    start(async () => {
      const result: ClientFormResult = await deleteClientAction(clientId);
      if (!result.ok) return setNotice({ tone: "bad", text: t(`errors.${result.code}`) });
      announceClientsChanged();
    });
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ tone: "ok", text: t("copied") });
    } catch {
      setNotice({ tone: "bad", text: t("errors.copy") });
    }
  };

  return (
    <div className="oml-col cl-link" data-clients="link">
      {url ? (
        <label className="oml-lb">
          {t("link")}
          <input className="oml-in" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          <span className="oml-hint">{t("linkHint")}</span>
        </label>
      ) : (
        <p className="oml-s">{t("noLink")}</p>
      )}
      {asking === "revoke" ? (
        <p className="oml-s" role="status">
          {t("revokeAsk")}
        </p>
      ) : null}
      <div className="oml-row cl-actions">
        {asking === "revoke" ? (
          <>
            <button type="button" className="oml-btn3 oml-sm oml-bad" onClick={revoke} disabled={pending} aria-busy={pending}>
              {t("revokeConfirm")}
            </button>
            <button type="button" className="oml-btn3 oml-sm" onClick={() => setAsking(null)}>
              {t("keep")}
            </button>
          </>
        ) : asking === "delete" ? (
          <>
            <button type="button" className="oml-btn3 oml-sm oml-bad" onClick={remove} disabled={pending}>
              {t("deleteConfirm")}
            </button>
            <button type="button" className="oml-btn3 oml-sm" onClick={() => setAsking(null)}>
              {t("keep")}
            </button>
          </>
        ) : (
          <>
            {url ? (
              <>
                <button type="button" className="oml-btn2 oml-sm" onClick={copy}>
                  {t("copy")}
                </button>
                <a className="oml-btn2 oml-sm" href={url} target="_blank" rel="noopener">
                  {t("open")}
                </a>
                <button type="button" className="oml-btn3 oml-sm" onClick={() => setAsking("revoke")} disabled={pending}>
                  {t("revoke")}
                </button>
              </>
            ) : (
              <button type="button" className="oml-btn2 oml-sm" onClick={share} disabled={pending} aria-busy={pending}>
                {t("share")}
              </button>
            )}
            <button type="button" className="oml-btn3 oml-sm" onClick={() => setAsking("delete")}>
              {t("delete")}
            </button>
          </>
        )}
      </div>
      {notice ? (
        <p className={`oml-s ${notice.tone === "ok" ? "oml-ok" : "oml-bad"}`} role={notice.tone === "ok" ? "status" : "alert"}>
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}
