"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { EditNotice, EditWindow, type FieldsProps } from "./edit-window";
import { TITLE_MAX } from "./model";
import { useProfileEdit } from "./use-profile-edit";

export function ProfileFieldsEditor({ profileId, businessName, canEdit }: { profileId: string; businessName: string; canEdit: boolean }) {
  const t = useTranslations("app.profileEdit");
  const edit = useProfileEdit(profileId);
  const opening = edit.pending && edit.phase.kind === "idle";

  return (
    <section className="oml-card fg-card" aria-labelledby="profile-edit-title" data-profile="fields-edit">
      <div className="oml-row oml-sp">
        <div className="oml-col fg-head">
          <h2 className="oml-h2" id="profile-edit-title">
            {t("title")}
          </h2>
          <p className="oml-s">{t("lede")}</p>
        </div>
        {canEdit ? (
          <button type="button" className="oml-btn2 oml-sm" onClick={() => edit.open()} disabled={edit.pending} aria-busy={opening} data-profile-edit-open="">
            {opening ? t("loading") : t("edit")}
          </button>
        ) : null}
      </div>
      {!canEdit ? <p className="oml-s">{t("ownerOnly")}</p> : null}
      <EditNotice edit={edit} />
      <EditWindow edit={edit} title={t("formTitle")} businessName={businessName}>
        {(props) => <ContactFields {...props} />}
      </EditWindow>
    </section>
  );
}

function ContactFields({ form, loaded, change }: FieldsProps) {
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
