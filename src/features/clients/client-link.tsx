"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { deleteClientAction, revokeClientAction, shareClientAction, type ClientFormResult, type ClientLinkResult } from "./actions";

type Notice = { tone: "ok" | "bad"; text: string } | null;

export function ClientLink({ clientId, initialUrl }: { clientId: string; initialUrl: string | null }) {
  const t = useTranslations("app.clients");
  const [url, setUrl] = useState(initialUrl);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);

  const apply = (result: ClientLinkResult, done: string) => {
    if (!result.ok) return setNotice({ tone: "bad", text: t(`errors.${result.code}`) });
    setUrl(result.url);
    setNotice({ tone: "ok", text: done });
  };
  const share = () => start(async () => apply(await shareClientAction(clientId), t("linkCreated")));
  const revoke = () => start(async () => apply(await revokeClientAction(clientId), t("linkRevoked")));
  const remove = () =>
    start(async () => {
      const result: ClientFormResult = await deleteClientAction(clientId);
      if (!result.ok) setNotice({ tone: "bad", text: t(`errors.${result.code}`) });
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
      <div className="oml-row cl-actions">
        {url ? (
          <>
            <button type="button" className="oml-btn2 oml-sm" onClick={copy}>
              {t("copy")}
            </button>
            <a className="oml-btn2 oml-sm" href={url} target="_blank" rel="noopener">
              {t("open")}
            </a>
            <button type="button" className="oml-btn3 oml-sm" onClick={revoke} disabled={pending}>
              {t("revoke")}
            </button>
          </>
        ) : (
          <button type="button" className="oml-btn2 oml-sm" onClick={share} disabled={pending} aria-busy={pending}>
            {t("share")}
          </button>
        )}
        {confirming ? (
          <>
            <button type="button" className="oml-btn3 oml-sm oml-bad" onClick={remove} disabled={pending}>
              {t("deleteConfirm")}
            </button>
            <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirming(false)}>
              {t("keep")}
            </button>
          </>
        ) : (
          <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirming(true)}>
            {t("delete")}
          </button>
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
