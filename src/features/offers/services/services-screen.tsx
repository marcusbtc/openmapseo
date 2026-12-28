"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { BusinessSelect } from "@/features/businesses/business-select";
import type { OfferItem } from "@/features/offers/model";
import { useCanOpen } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";
import { useCanWrite } from "@/ui/app/writer";

import { useGoogleServices, type GoogleOffers } from "../use-google-services";
import { useOffers } from "../use-offers";

import { DeliveryDialog } from "./delivery-dialog";
import type { ServiceFacts } from "./facts";
import { ServicesHero } from "./hero";
import { ServiceIdeas } from "./ideas";
import { googleStatus, nextServiceStep } from "./model";
import { ServiceCards } from "./service-cards";
import { ServiceDialog } from "./service-dialog";

export type ServicesScreenProps = {
  items: OfferItem[];
  businessId: string | null;
  businessName: string;
  sample: boolean;
  unreadable?: boolean;
  google?: GoogleOffers;
  facts?: ServiceFacts | null;
};

export function ServicesScreen({ items: saved, businessId, businessName, sample, unreadable = false, google = null, facts = null }: ServicesScreenProps) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  const titleId = useId();
  const canWrite = useCanWrite();
  const offers = useOffers({ businessId, type: "services", items: saved, sample, unreadable });
  const services = useGoogleServices({ type: "services", sample, google, canStore: offers.canStore });
  const { notice, canStore, open, setEditing } = offers;
  const items = sample ? offers.items : saved;
  const status = googleStatus(google, sample);
  const step = nextServiceStep(items, status, useCanOpen()("/app/connections"));
  const addNamed = (name: string) => {
    open(null);
    setEditing({ id: null, name, description: "", price: "", onGoogle: false });
  };

  return (
    <div className="oml-page" data-type="services">
      <PageHeader title={ts("title")} lede={ts("lede", { name: businessName })}>
        <BusinessSelect />
        {canWrite && services.withGoogle && items.length ? (
          <button type="button" className="oml-btn2" disabled={services.googleBusy} aria-busy={services.googleBusy} onClick={services.readFromGoogle} data-offers-read-google="">
            {t("readGoogleAgain")}
          </button>
        ) : null}
      </PageHeader>

      {sample ? <p className="oml-notice">{t("sampleNote")}</p> : null}
      {notice ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {notice}
        </p>
      ) : null}
      {services.googleNotice ? (
        <p className="oml-notice" data-tone={services.googleNotice.ok ? "ok" : "bad"} role={services.googleNotice.ok ? "status" : "alert"} data-offers-notice-google="">
          {services.googleNotice.text}
        </p>
      ) : null}

      {unreadable ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {t("unreadable")}
        </p>
      ) : (
        <>
          <ServicesHero businessName={businessName} rating={facts?.rating ?? null} items={items} status={status} step={step} open={open} services={services} />
          {items.length ? <ServiceCards items={items} offers={offers} connected={status === "connected"} addIsMain={step === "add"} /> : null}
          {facts?.ideas.length ? <ServiceIdeas ideas={facts.ideas} onAdd={addNamed} disabled={!canStore} /> : null}
        </>
      )}

      <ServiceDialog offers={offers} connected={status === "connected"} titleId={titleId} />
      <DeliveryDialog services={services} />
    </div>
  );
}
