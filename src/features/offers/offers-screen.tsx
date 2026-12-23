"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import type { OfferItem, OfferKind } from "@/features/offers/model";
import { BusinessSelect } from "@/features/businesses/business-select";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import { OfferDialog } from "./offer-dialog";
import { OffersTable } from "./offers-table";
import { useGoogleServices, type GoogleOffers } from "./use-google-services";
import { useOffers } from "./use-offers";

export function OffersScreen({
  tipo,
  items: initialItems,
  businessId,
  businessName,
  exemplo,
  ilegivel = false,
  google = null,
}: {
  tipo: OfferKind;
  items: OfferItem[];
  businessId: string | null;
  businessName: string;
  exemplo: boolean;
  ilegivel?: boolean;
  google?: GoogleOffers;
}) {
  const t = useTranslations("app.ofertas");
  const tt = useTranslations(`app.ofertas.${tipo}`);
  const offers = useOffers({ businessId, tipo, items: initialItems, exemplo, ilegivel });
  const { items, notice, canStore, open } = offers;
  const titleId = useId();
  const idGoogle = useId();
  const services = useGoogleServices({ tipo, exemplo, google, canStore });
  const { showGoogle, comGoogle, googleNotice, googleBusy, readFromGoogle } = services;

  const addButton = (
    <button type="button" className="oml-btn" onClick={() => open(null)} disabled={!canStore}>
      {tt("add")}
    </button>
  );
  const readGoogleButton = (empty: boolean) =>
    tipo === "products" ? null : (
      <button type="button" className="oml-btn2" disabled={!comGoogle || googleBusy} aria-busy={googleBusy} aria-describedby={idGoogle} onClick={readFromGoogle} data-offers-read-google="">
        {empty ? t("readGoogle") : t("readGoogleAgain")}
      </button>
    );
  const googleRating =
    tipo === "products" ? (
      tt("googleNote")
    ) : exemplo ? (
      t("googleSample")
    ) : google?.tipo === "conectado" ? (
      t("googleConnected")
    ) : google?.tipo === "sem_vinculo" ? (
      <>
        {t("googleNotLinked", { name: google.negocio?.nome ?? businessName })} <Link href="/app/connections">{t("googleConnectLink")}</Link>
      </>
    ) : (
      <>
        {google?.tipo === "caiu" ? t("googleDropped") : t("googleConnect")} <Link href="/app/connections">{t("googleConnectLink")}</Link>
      </>
    );

  return (
    <div className="oml-page" data-type={tipo}>
      <PageHeader title={tt("title")} lede={tt("lede", { name: businessName })}>
        <BusinessSelect />
        {items.length ? (
          <>
            {readGoogleButton(false)}
            {addButton}
          </>
        ) : null}
      </PageHeader>

      {exemplo ? <p className="oml-s">{t("sampleNote")}</p> : null}
      {ilegivel ? (
        <p className="oml-p oml-bad" role="alert">
          {t("unreadable")}
        </p>
      ) : null}
      {notice ? (
        <p className="oml-s" role="status">
          {notice}
        </p>
      ) : null}
      {googleNotice ? (
        <p className={`oml-s ${googleNotice.ok ? "oml-ok" : "oml-bad"}`} role={googleNotice.ok ? "status" : "alert"} data-offers-notice-google="">
          {googleNotice.texto}
        </p>
      ) : null}

      {items.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{tt("emptyBody")}</p>
          <div className="oml-row">
            {addButton}
            {readGoogleButton(true)}
          </div>
          {tipo === "services" && !comGoogle ? (
            <p className="oml-s" id={idGoogle}>
              {googleRating}
            </p>
          ) : null}
        </section>
      ) : (
        <OffersTable tipo={tipo} offers={offers} services={services} idGoogle={idGoogle} googleRating={googleRating} />
      )}

      <OfferDialog tipo={tipo} offers={offers} showGoogle={showGoogle} titleId={titleId} />
    </div>
  );
}
