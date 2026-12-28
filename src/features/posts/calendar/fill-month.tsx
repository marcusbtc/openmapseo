"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type RefObject } from "react";

import { FILL_MONTH_MAX, TONES, TOPIC_MAX, WRITING_LANGUAGES, type Tone, type WritingLanguage } from "../ai-writer";
import { fillMonthAction } from "../actions";
import { useWork } from "@/ui/state/use-work";

const COUNTS = Array.from({ length: FILL_MONTH_MAX }, (_, index) => index + 1);

function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2023, 0, 1 + index))));
}

export function FillMonth({ dialog, onDone, profileId, price, imagePrice, defaultLanguage, timeZone }: { dialog: RefObject<HTMLDialogElement | null>; onDone: (text: string) => void; profileId: string | null; price: number; imagePrice: number | null; defaultLanguage: WritingLanguage; timeZone: string }) {
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const [count, setCount] = useState(4);
  const [weekdays, setWeekdays] = useState<number[]>([2]);
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<WritingLanguage>(defaultLanguage);
  const [tone, setTone] = useState<Tone>("friendly");
  const [withImage, setWithImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const names = weekdayNames(locale);
  const images = imagePrice !== null && withImage;
  const total = (price + (images ? imagePrice : 0)) * count;

  function toggle(day: number) {
    setWeekdays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day].sort()));
  }

  function run() {
    setError(null);
    start(async () => {
      const result = await fillMonthAction({ profileId, count, weekdays, topic, language, tone, timeZone, withImage: images });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const parts = [t("fill.done", { count: result.created })];
      if (result.failed) parts.push(t("fill.partial", { failed: result.failed }));
      if (result.imagesFailed) parts.push(t("fill.partialImages", { failed: result.imagesFailed }));
      dialog.current?.close();
      onDone(parts.join(" "));
      router.refresh();
    });
  }

  return (
    <dialog ref={dialog} className="oml-dialog" aria-labelledby={`${id}-title`} data-fill-month="">
      <div className="oml-dialog-head">
        <h2 className="oml-h2" id={`${id}-title`}>
          {t("fill.title")}
        </h2>
        <button type="button" className="oml-btn3" aria-label={t("aiImage.close")} onClick={() => dialog.current?.close()}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="oml-form ap-fill-body">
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
        {imagePrice !== null ? (
          <label className="ap-weekday ap-fill-image">
            <input type="checkbox" checked={withImage} disabled={pending} onChange={(event) => setWithImage(event.target.checked)} data-fill-image="" />
            <span>
              {t("fill.withImage")}
              <span className="oml-hint">{t("fill.withImageHint", { credits: imagePrice })}</span>
            </span>
          </label>
        ) : null}
        <div className="oml-row ap-actions">
          <button type="button" className="oml-btn" disabled={pending || !weekdays.length} onClick={run}>
            {pending ? (images ? t("fill.workingImages") : t("fill.working")) : t("fill.submitButton", { count })}
          </button>
          <span className="oml-hint" data-fill-cost="">{t("fill.cost", { credits: total })}</span>
        </div>
        <p className={error ? "oml-notice" : "cx-only-reader"} data-tone={error ? "bad" : undefined} role="status" aria-live="polite">
          {error ?? ""}
        </p>
      </div>
    </dialog>
  );
}
