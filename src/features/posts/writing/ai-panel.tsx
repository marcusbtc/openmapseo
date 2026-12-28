"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { TONES, TOPIC_MAX, WRITING_LANGUAGES, type AiPost, type Tone, type WritingLanguage } from "../ai-writer";
import { writePostDraftAction } from "../actions";
import type { PostKind } from "../model";
import { useWork } from "@/ui/state/use-work";

export function AiPanel({
  profileId,
  kind,
  defaultLanguage,
  aiOn,
  price,
  open,
  disabled,
  onDraft,
}: {
  profileId: string | null;
  kind: PostKind;
  defaultLanguage: WritingLanguage;
  aiOn: boolean;
  price: number;
  open: boolean;
  disabled: boolean;
  onDraft: (draft: AiPost) => void;
}) {
  const t = useTranslations("app.calendario.ai");
  const id = useId();
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<WritingLanguage>(defaultLanguage);
  const [tone, setTone] = useState<Tone>("friendly");
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, start] = useWork();

  function write() {
    setMessage(null);
    start(async () => {
      const result = await writePostDraftAction({ profileId, topic, kind, language, tone });
      if (!result.ok) {
        setMessage({ tone: "bad", text: result.error });
        return;
      }
      onDraft(result.draft);
      setMessage({ tone: "ok", text: t("done") });
    });
  }

  return (
    <details className="oml-fold oml-fold-box" open={open || undefined} data-ai-panel="">
      <summary>{t("title")}</summary>
      {aiOn ? (
        <div className="oml-form">
          <p className="oml-s">{t("lede")}</p>
          <label className="oml-lb" htmlFor={`${id}-topic`}>
            {t("topicLabel")}
          </label>
          <textarea
            id={`${id}-topic`}
            className="oml-in"
            rows={2}
            maxLength={TOPIC_MAX}
            value={topic}
            placeholder={t("topicHint")}
            disabled={disabled || pending}
            onChange={(event) => setTopic(event.target.value)}
          />
          <div className="ap-two">
            <label className="oml-lb">
              {t("languageLabel")}
              <select className="oml-in" value={language} disabled={disabled || pending} onChange={(event) => setLanguage(event.target.value as WritingLanguage)}>
                {WRITING_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {t(`language.${code}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="oml-lb">
              {t("toneLabel")}
              <select className="oml-in" value={tone} disabled={disabled || pending} onChange={(event) => setTone(event.target.value as Tone)}>
                {TONES.map((name) => (
                  <option key={name} value={name}>
                    {t(`tone.${name}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="oml-row ap-actions">
            <button type="button" className="oml-btn2" disabled={disabled || pending || !topic.trim()} onClick={write}>
              {pending ? t("writing") : t("submitButton")}
            </button>
            <span className="oml-hint">{t("cost", { credits: price })}</span>
          </div>
          <p className={message ? `oml-notice` : "cx-only-reader"} data-tone={message?.tone} role="status" aria-live="polite">
            {message?.text ?? ""}
          </p>
        </div>
      ) : (
        <p className="oml-s">{t("off")}</p>
      )}
    </details>
  );
}
