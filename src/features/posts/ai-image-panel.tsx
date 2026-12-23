"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import { generatePostImageAction } from "./actions";
import { IMAGE_PROMPT_MAX } from "./image-prompt";

type Result = { url: string; charged: number };
type Message = { tone: "ok" | "bad"; text: string };

export function AiImagePanel({ profileId, price, initialPrompt, disabled, onUse, onClose }: { profileId: string | null; price: number; initialPrompt: string; disabled: boolean; onUse: (url: string) => void; onClose: () => void }) {
  const t = useTranslations("app.calendario.aiImage");
  const id = useId();
  const [prompt, setPrompt] = useState(initialPrompt);
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, start] = useTransition();

  function generate() {
    setMessage(null);
    start(async () => {
      const answer = await generatePostImageAction({ profileId, prompt });
      if (!answer.ok) {
        setMessage({ tone: "bad", text: answer.erro });
        return;
      }
      setResult({ url: answer.url, charged: answer.charged });
      setMessage({ tone: "ok", text: t("charged", { credits: answer.charged }) });
    });
  }

  function use(url: string) {
    onUse(url);
    setResult(null);
    setMessage({ tone: "ok", text: t("used") });
  }

  return (
    <section className="oml-col ap-ai-image" aria-labelledby={`${id}-title`} data-ai-image="">
      <div className="oml-row oml-sp">
        <h4 id={`${id}-title`} className="oml-lb">
          {t("title")}
        </h4>
        <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={onClose}>
          {t("close")}
        </button>
      </div>
      <label className="oml-lb" htmlFor={`${id}-prompt`}>
        {t("promptLabel")}
      </label>
      <textarea
        id={`${id}-prompt`}
        className="oml-in"
        rows={4}
        maxLength={IMAGE_PROMPT_MAX}
        value={prompt}
        disabled={disabled || pending}
        aria-describedby={`${id}-hint`}
        onChange={(event) => setPrompt(event.target.value)}
      />
      <p id={`${id}-hint`} className="oml-hint">
        {t("promptHint")}
      </p>
      <div className="oml-row ap-ai-actions">
        <button type="button" className="oml-btn2" disabled={disabled || pending || !prompt.trim()} onClick={generate} data-ai-image-generate="">
          {pending ? t("generating") : result ? t("retry", { credits: price }) : t("generate", { credits: price })}
        </button>
        <span className="oml-hint">{t("each", { credits: price })}</span>
      </div>
      {result ? (
        <figure className="oml-col ap-ai-image-result">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={result.url} alt={t("resultAlt")} referrerPolicy="no-referrer" />
          <figcaption className="oml-row ap-ai-actions">
            <span className="oml-s">{t("resultLabel")}</span>
            <button type="button" className="oml-btn2 oml-sm" disabled={disabled || pending} onClick={() => use(result.url)} data-ai-image-use="">
              {t("use")}
            </button>
          </figcaption>
        </figure>
      ) : null}
      <p className={message ? "oml-notice" : "cx-only-reader"} data-tone={message?.tone} role={message?.tone === "bad" ? "alert" : "status"} aria-live="polite">
        {message?.text ?? ""}
      </p>
    </section>
  );
}
