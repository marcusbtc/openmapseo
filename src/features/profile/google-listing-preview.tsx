"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Edit, GoogleListing } from "@/platform/google-business/listing";

import { HoursTable } from "./google-listing-hours";
import { ServiceChanges } from "./google-listing-service-changes";

type PreviewProps = { listing: GoogleListing; edit: Edit; businessName: string; error?: string; pending: boolean; send: () => void; back: () => void };

export function GoogleListingPreview({ listing, edit: e, businessName, error, pending, send, back }: PreviewProps) {
  const t = useTranslations("app.fichaGoogle");
  let before: ReactNode = null;
  let after: ReactNode = null;
  if (e.descricao !== undefined) {
    before = <p className="oml-p profile-desc">{listing.description || t("empty")}</p>;
    after = <p className="oml-p profile-desc">{e.descricao || t("empty")}</p>;
  } else if (e.horario) {
    before = <HoursTable hours={listing.hours} />;
    after = <HoursTable hours={e.horario} />;
  }

  return (
    <section className="oml-col fg-board" data-listing-preview="">
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("confirmTitle", { name: businessName })}
      </h3>
      <p className="oml-s">{t("confirmText")}</p>
      {e.servicos ? (
        <ServiceChanges before={listing.services} after={e.servicos} />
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
      {e.servicos && listing.structuredCount ? <p className="oml-s">{t("structuredKept", { n: listing.structuredCount })}</p> : null}
      {error ? (
        <p className="oml-p oml-bad" role="alert">
          {error}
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
