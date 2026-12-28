"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { createGridLink, revokeGridLink, type ShareLinkResult } from "./share-actions";
import { useWork } from "@/ui/state/use-work";
import { WriterOnly } from "@/ui/app/writer";

type Notice = { tone: "ok" | "bad"; text: string } | null;

export function GridSharePanel({ gridId, initialUrl, pdfHref }: { gridId: string; initialUrl: string | null; pdfHref: string }) {
  const t = useTranslations("app.gridLink");
  const [url, setUrl] = useState(initialUrl);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useWork();

  const apply = (result: ShareLinkResult, done: string) => {
    if (!result.ok) {
      setNotice({ tone: "bad", text: t(`errors.${result.code}`) });
      return;
    }
    setUrl(result.url);
    setNotice({ tone: "ok", text: done });
  };
  const create = () => start(async () => apply(await createGridLink(gridId), t("created")));
  const revoke = () => start(async () => apply(await revokeGridLink(gridId), t("revoked")));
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
    <section className="oml-card gr-share" aria-labelledby="gr-share-title" data-grid="share">
      <div className="gr-who-head">
        <h2 id="gr-share-title" className="oml-h3">
          {t("title")}
        </h2>
        {url ? null : <p className="oml-s">{t("lede")}</p>}
      </div>
      {url ? (
        <>
          <label className="oml-lb">
            {t("linkLabel")}
            <input className="oml-in gr-share-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <span className="oml-hint">{t("linkHint")}</span>
          </label>
          <div className="oml-row">
            <button type="button" className="oml-btn2 oml-sm" onClick={copy}>
              {t("copy")}
            </button>
            <a className="oml-btn2 oml-sm" href={pdfHref} target="_blank" rel="noopener">
              {t("pdf")}
            </a>
            <WriterOnly>
              <button type="button" className="oml-btn3 oml-sm" onClick={revoke} disabled={pending}>
                {t("revoke")}
              </button>
            </WriterOnly>
          </div>
        </>
      ) : (
        <div className="oml-row">
          <WriterOnly>
            <button type="button" className="oml-btn2 oml-sm" onClick={create} disabled={pending} aria-busy={pending}>
              {t("create")}
            </button>
          </WriterOnly>
          <a className="oml-btn2 oml-sm" href={pdfHref} target="_blank" rel="noopener">
            {t("pdf")}
          </a>
        </div>
      )}
      {notice ? (
        <p className={`oml-s ${notice.tone === "ok" ? "oml-ok" : "oml-bad"}`} role={notice.tone === "ok" ? "status" : "alert"}>
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
