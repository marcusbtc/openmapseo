"use client";

import { useTranslations } from "next-intl";

import { ImagePicker } from "./images/image-picker";
import { imageSubject } from "./images/image-prompt";
import { TEXT_LIMIT, TITLE_LIMIT } from "./model";
import { BUTTONS, KINDS } from "./post-fields";
import { StatusChip } from "./status-chip";
import type { CalendarSetup, PostCalendarState } from "./calendar/use-post-calendar";
import { ownBusiness } from "./scheduling/use-post-scheduling";
import { useCanWrite, WriterOnly } from "@/ui/app/writer";

export function PostForm({ setup, calendar }: { setup: CalendarSetup; calendar: PostCalendarState }) {
  const { canStore, imageAi } = setup;
  const canScheduleHere = setup.connected && setup.canSchedule;
  const canWrite = useCanWrite();
  const { texts, post, locked, pending, fields, setFields, statusFor, statusLabel, applyCommand, keep, remove, studioOpen } = calendar;
  const t = useTranslations("app.calendario");
  const tg = useTranslations("app.postagensGoogle");

  return (
    <form className="oml-card" aria-label={post ? t("editPost") : t("newPost")} onSubmit={keep}>
      <div className="oml-row oml-sp">
        {post ? <StatusChip status={statusFor(post)} label={statusLabel(statusFor(post))} /> : <span className="oml-tag">{t("newDraft")}</span>}
        <span className="oml-s" aria-live="polite">
          {pending ? t("saving") : post?.fase === "aprovado" && canWrite ? t("reopenToEdit") : null}
        </span>
      </div>
      <div className="oml-seg ap-types" role="group" aria-label={t("postType")}>
        {KINDS.map((kind) => (
          <button key={kind} type="button" aria-pressed={fields.type === kind} disabled={locked} onClick={() => setFields({ ...fields, type: kind })}>
            {texts.type[kind]}
          </button>
        ))}
      </div>
      <label className="oml-lb">
        {t("fieldTitle")}
        <input className="oml-in" value={fields.title} maxLength={TITLE_LIMIT} disabled={locked} onChange={(event) => setFields({ ...fields, title: event.target.value })} required />
        <span className="oml-hint oml-mono">
          {fields.title.length}/{TITLE_LIMIT}
        </span>
      </label>
      <label className="oml-lb">
        {t("fieldText")}
        <textarea className="oml-in" rows={5} value={fields.text} maxLength={TEXT_LIMIT} disabled={locked} onChange={(event) => setFields({ ...fields, text: event.target.value })} required />
        <span className="oml-hint oml-mono">
          {fields.text.length}/{TEXT_LIMIT}
        </span>
      </label>
      <div className="ap-two">
        <label className="oml-lb">
          {t("fieldDay")}
          <input className="oml-in" type="date" value={fields.day} disabled={locked} onChange={(event) => setFields({ ...fields, day: event.target.value })} required />
        </label>
        <label className="oml-lb">
          {t("fieldButton")}
          <select
            className="oml-in"
            value={fields.ctaType}
            disabled={locked}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "nenhum" || value === "ligar" || value === "saber_mais" || value === "reservar" || value === "pedir") {
                setFields({ ...fields, ctaType: value });
              }
            }}
          >
            {BUTTONS.map((button) => (
              <option key={button} value={button}>
                {texts.cta[button]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {fields.ctaType === "saber_mais" || fields.ctaType === "reservar" || fields.ctaType === "pedir" ? (
        <label className="oml-lb">
          {t("fieldLink")}
          <input className="oml-in" type="url" inputMode="url" placeholder="https://" value={fields.ctaUrl} disabled={locked} onChange={(event) => setFields({ ...fields, ctaUrl: event.target.value })} required />
        </label>
      ) : null}
      <ImagePicker
        value={fields.imageUrl}
        profileId={ownBusiness(post, setup)}
        disabled={locked || pending || !canStore}
        texts={{
          label: t("image.label"),
          none: t("image.none"),
          upload: t("image.upload"),
          uploading: t("image.uploading"),
          pick: t("image.pick"),
          loading: t("image.loading"),
          remove: t("image.remove"),
          ai: t("aiImage.open"),
          pickerLabel: t("image.pickerLabel"),
          noPhotos: t("image.noPhotos"),
          choose: (n) => t("image.choose", { n }),
          alt: t("image.alt"),
          error: (code) => (code === "desconectado" ? tg("connectLede") : code === "caiu" ? tg("dropped") : tg.has(`errors.${code}`) ? tg(`errors.${code}`) : tg("errors.indisponivel")),
        }}
        ai={imageAi ? { ...imageAi, subject: imageSubject(fields.title, fields.text), language: setup.defaultLanguage, startOpen: studioOpen } : null}
        onChange={(imageUrl) => setFields((current) => ({ ...current, imageUrl }))}
      />
      <WriterOnly>
        <div className="oml-row ap-actions">
          {post && !locked ? (
            <button type="button" className={canScheduleHere ? "oml-btn2" : "oml-btn"} disabled={pending} onClick={() => applyCommand({ tipo: "aprovar", id: post.id, now: new Date().toISOString() })}>
              {t("approve")}
            </button>
          ) : null}
          {locked && post ? (
            <button type="button" className="oml-btn2" disabled={pending} onClick={() => applyCommand({ tipo: "reabrir", id: post.id })}>
              {t("reopen")}
            </button>
          ) : (
            <button type="submit" className={post ? "oml-btn2" : "oml-btn"} disabled={pending}>
              {post ? t("saveDraft") : t("createDraft")}
            </button>
          )}
          {post ? (
            <button
              type="button"
              className="oml-btn3 ap-delete"
              disabled={pending}
              onClick={() => remove(post.id)}
            >
              {t("delete")}
            </button>
          ) : null}
        </div>
      </WriterOnly>
    </form>
  );
}
