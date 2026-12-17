"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import { FILL_MONTH_MAX, TONES, TOPIC_MAX, WRITING_LANGUAGES, type Tone, type WritingLanguage } from "./ai-writer";
import { fillMonthAction } from "./actions";

const COUNTS = Array.from({ length: FILL_MONTH_MAX }, (_, index) => index + 1);

function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2023, 0, 1 + index))));
}

export function FillMonth({ aiOn, price, defaultLanguage, timeZone }: { aiOn: boolean; price: number; defaultLanguage: WritingLanguage; timeZone: string }) {
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const [count, setCount] = useState(4);
  const [weekdays, setWeekdays] = useState<number[]>([2, 4]);
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<WritingLanguage>(defaultLanguage);
  const [tone, setTone] = useState<Tone>("friendly");
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const names = weekdayNames(locale);

  function toggle(day: number) {
    setWeekdays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day].sort()));
  }

  function run() {
    setMessage(null);
    start(async () => {
      const result = await fillMonthAction({ count, weekdays, topic, language, tone, timeZone });
      if (!result.ok) {
        setMessage({ tone: "bad", text: result.erro });
        return;
      }
      const parts = [t("fill.done", { count: result.created })];
      if (result.failed) parts.push(t("fill.partial", { failed: result.failed }));
      setMessage({ tone: "ok", text: parts.join(" ") });
      router.refresh();
    });
  }

  return (
    <details className="oml-fold oml-fold-box" data-fill-month="">
      <summary>{t("fill.title")}</summary>
      {aiOn ? (
        <div className="oml-col ap-ai-body">
          <p className="oml-s">{t("fill.lede")}</p>
          <div className="ap-two">
            <label className="oml-lb">
              {t("fill.countLabel")}
              <select className="oml-in" value={count} disabled={pending} onChange={(event) => setCount(Number(event.target.value))}>
                {COUNTS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="oml-lb">
              {t("ai.toneLabel")}
              <select className="oml-in" value={tone} disabled={pending} onChange={(event) => setTone(event.target.value as Tone)}>
                {TONES.map((name) => (
                  <option key={name} value={name}>
                    {t(`ai.tone.${name}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="ap-weekdays">
            <legend className="oml-lb">{t("fill.weekdaysLabel")}</legend>
            <div className="oml-row ap-weekday-list">
              {names.map((name, day) => (
                <label key={name} className="ap-weekday">
                  <input type="checkbox" checked={weekdays.includes(day)} disabled={pending} onChange={() => toggle(day)} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="oml-lb" htmlFor={`${id}-notes`}>
            {t("fill.notesLabel")}
          </label>
          <textarea id={`${id}-notes`} className="oml-in" rows={2} maxLength={TOPIC_MAX} value={topic} placeholder={t("fill.notesHint")} disabled={pending} onChange={(event) => setTopic(event.target.value)} />
          <label className="oml-lb">
            {t("ai.languageLabel")}
            <select className="oml-in" value={language} disabled={pending} onChange={(event) => setLanguage(event.target.value as WritingLanguage)}>
              {WRITING_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {t(`ai.language.${code}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="oml-row ap-ai-actions">
            <button type="button" className="oml-btn2" disabled={pending || !weekdays.length} onClick={run}>
              {pending ? t("fill.working") : t("fill.submitButton", { count })}
            </button>
            <span className="oml-hint">{t("fill.cost", { credits: price * count })}</span>
          </div>
          <p className={message ? "oml-notice" : "cx-only-reader"} data-tone={message?.tone} role="status" aria-live="polite">
            {message?.text ?? ""}
          </p>
        </div>
      ) : (
        <p className="oml-s">{t("ai.off")}</p>
      )}
    </details>
  );
}
