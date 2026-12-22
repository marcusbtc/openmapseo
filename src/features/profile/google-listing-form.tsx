"use client";

import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import { DESCRIPTION_MAX } from "@/platform/google-business/listing";

import type { Fields } from "./google-listing-fields";
import { HoursFields } from "./google-listing-hours";
import { ServicesFields } from "./google-listing-services";

export function GoogleListingForm({
  campos,
  erro,
  pendente,
  changes,
  previa,
  close: closePanel,
}: {
  campos: Fields;
  erro?: string;
  pendente: boolean;
  changes: (c: Fields) => void;
  previa: (c: Fields) => void;
  close: () => void;
}) {
  const t = useTranslations("app.fichaGoogle");
  const id = useId();
  let body: ReactNode = null;
  let title = "";

  if (campos.parte === "descricao") {
    title = t("editDescription");
    body = (
      <label className="oml-col fg-field">
        <span className="oml-s">{t("description")}</span>
        <textarea className="oml-in fg-text" rows={8} maxLength={DESCRIPTION_MAX} value={campos.descricao} onChange={(e) => changes({ ...campos, descricao: e.target.value })} />
        <span className="oml-s" aria-live="polite">
          {t("count", { n: [...campos.descricao].length, max: DESCRIPTION_MAX })}
        </span>
      </label>
    );
  }

  if (campos.parte === "horario") {
    title = t("editHours");
    body = <HoursFields campos={campos} changes={changes} />;
  }

  if (campos.parte === "servicos") {
    title = t("editServices");
    body = <ServicesFields campos={campos} changes={changes} />;
  }

  return (
    <form
      className="oml-col fg-board"
      aria-describedby={`${id}-dica`}
      data-listing-form={campos.parte}
      onSubmit={(e) => {
        e.preventDefault();
        previa(campos);
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {title}
      </h3>
      <p className="oml-s" id={`${id}-dica`}>
        {t("previewHint")}
      </p>
      {body}
      {erro ? (
        <p className="oml-p oml-bad" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="submit" className="oml-btn" disabled={pendente} aria-busy={pendente} data-listing-preview="">
          {t("preview")}
        </button>
        <button type="button" className="oml-btn2" disabled={pendente} onClick={closePanel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
