"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import type { FieldsProps } from "./edit-window";
import { TITLE_MAX } from "./model";

export function ContactFields({ form, loaded, change }: FieldsProps) {
  const t = useTranslations("app.profileEdit");
  const id = useId();
  const nameChanged = form.title.trim() !== loaded.title.trim();

  return (
    <>
      <label className="oml-col fg-field">
        <span className="oml-lb">{t("name")}</span>
        <input className="oml-in" value={form.title} maxLength={TITLE_MAX} required onChange={(e) => change({ ...form, title: e.target.value })} aria-describedby={`${id}-name`} data-profile-edit-field="title" />
        <span className={nameChanged ? "oml-hint oml-warn" : "oml-hint"} id={`${id}-name`} data-profile-edit-warning={nameChanged ? "name" : undefined}>
          {t("nameWarning")}
        </span>
      </label>

      <label className="oml-col fg-field">
        <span className="oml-lb">{t("phone")}</span>
        <input className="oml-in" type="tel" value={form.phone} maxLength={40} onChange={(e) => change({ ...form, phone: e.target.value })} aria-describedby={`${id}-phone`} autoComplete="off" data-profile-edit-field="phone" />
        <span className="oml-hint" id={`${id}-phone`}>
          {t("phoneHint")}
        </span>
      </label>

      <label className="oml-col fg-field">
        <span className="oml-lb">{t("website")}</span>
        <input className="oml-in" type="text" inputMode="url" value={form.website} maxLength={2000} onChange={(e) => change({ ...form, website: e.target.value })} autoComplete="off" spellCheck={false} data-profile-edit-field="website" />
      </label>
    </>
  );
}
