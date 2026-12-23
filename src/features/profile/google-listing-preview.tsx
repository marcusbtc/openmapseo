"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Edit, GoogleListing } from "@/platform/google-business/listing";

import { HoursTable } from "./google-listing-hours";
import { ServiceChanges } from "./google-listing-service-changes";

type PreviewProps = { ficha: GoogleListing; edit: Edit; businessName: string; erro?: string; pending: boolean; send: () => void; back: () => void };

export function GoogleListingPreview({ ficha, edit: e, businessName, erro, pending, send, back }: PreviewProps) {
  const t = useTranslations("app.fichaGoogle");
  let before: ReactNode = null;
  let after: ReactNode = null;
  if (e.descricao !== undefined) {
    before = <p className="oml-p profile-desc">{ficha.descricao || t("empty")}</p>;
    after = <p className="oml-p profile-desc">{e.descricao || t("empty")}</p>;
  } else if (e.horario) {
    before = <HoursTable hours={ficha.horario} />;
    after = <HoursTable hours={e.horario} />;
  }

  return (
    <section className="oml-col fg-board" data-listing-preview="">
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("confirmTitle", { name: businessName })}
      </h3>
      <p className="oml-s">{t("confirmText")}</p>
      {e.servicos ? (
        <ServiceChanges before={ficha.servicos} after={e.servicos} />
      ) : (
        <div className="oml-g2 fg-compare">
          <div className="oml-col fg-side">
            <p className="oml-k">{t("before")}</p>
            {before}
          </div>
          <div className="oml-col fg-side fg-side--new">
            <p className="oml-k">{t("after")}</p>
            {after}
          </div>
        </div>
      )}
      {e.servicos && ficha.estruturados ? <p className="oml-s">{t("structuredKept", { n: ficha.estruturados })}</p> : null}
      {erro ? (
        <p className="oml-p oml-bad" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={send} data-listing-send="">
          {pending ? t("sending") : t("send")}
        </button>
        <button type="button" className="oml-btn2" disabled={pending} onClick={back}>
          {t("back")}
        </button>
      </div>
    </section>
  );
}
