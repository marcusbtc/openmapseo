"use client";

import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import { DESCRIPTION_MAX } from "@/platform/google-business/listing";

import type { Fields } from "./google-listing-fields";
import { HoursFields } from "./google-listing-hours";
import { ServicesFields } from "./google-listing-services";

export function GoogleListingForm({
  fields,
  error,
  pending,
  changes,
  preview,
  close: closePanel,
}: {
  fields: Fields;
  error?: string;
  pending: boolean;
  changes: (c: Fields) => void;
  preview: (c: Fields) => void;
  close: () => void;
}) {
  const t = useTranslations("app.fichaGoogle");
  const id = useId();
  let body: ReactNode = null;
  let title = "";

  if (fields.part === "descricao") {
    title = t("editDescription");
    body = (
      <label className="oml-col fg-field">
        <span className="oml-s">{t("description")}</span>
        <textarea className="oml-in fg-text" rows={8} maxLength={DESCRIPTION_MAX} value={fields.description} onChange={(e) => changes({ ...fields, description: e.target.value })} />
        <span className="oml-s" aria-live="polite">
          {t("count", { n: [...fields.description].length, max: DESCRIPTION_MAX })}
        </span>
      </label>
    );
  }

  if (fields.part === "horario") {
    title = t("editHours");
    body = <HoursFields fields={fields} changes={changes} />;
  }

  if (fields.part === "servicos") {
    title = t("editServices");
    body = <ServicesFields fields={fields} changes={changes} />;
  }

  return (
    <form
      className="oml-col fg-board"
      aria-describedby={`${id}-dica`}
      data-listing-form={fields.part}
      onSubmit={(e) => {
        e.preventDefault();
        preview(fields);
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {title}
      </h3>
      <p className="oml-s" id={`${id}-dica`}>
        {t("previewHint")}
      </p>
      {body}
      {error ? (
        <p className="oml-p oml-bad" role="alert">
          {error}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending} data-listing-preview="">
          {t("preview")}
        </button>
        <button type="button" className="oml-btn2" disabled={pending} onClick={closePanel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
