"use client";

import { Check, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { OfferItem } from "@/features/offers/model";

import type { OffersState } from "../use-offers";

import { SERVICE_VIEWS, servicesIn, type ServiceView } from "./model";

const SEARCH_FROM = 7;

function ServiceCard({ item, connected, open, disabled }: { item: OfferItem; connected: boolean; open: (item: OfferItem) => void; disabled: boolean }) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  return (
    <li className="oml-tile sv-card" data-service="">
      <div className="sv-card-head">
        <h3 className="oml-h3">{item.name}</h3>
        <button type="button" className="sv-pencil" aria-haspopup="dialog" aria-label={t("editLabel", { name: item.name })} title={t("edit")} onClick={() => open(item)} disabled={disabled}>
          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {item.description ? (
        <p className="sv-card-text">{item.description}</p>
      ) : (
        <button type="button" className="sv-missing" aria-haspopup="dialog" onClick={() => open(item)} disabled={disabled}>
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          {ts("writeDescription")}
        </button>
      )}
      <div className="sv-card-foot">
        <span className={item.price ? "sv-price" : "oml-hint"}>{item.price || t("noPrice")}</span>
        {connected ? (
          <span className="oml-chip" data-tone={item.onGoogle ? "ok" : undefined}>
            {item.onGoogle ? <Check size={12} strokeWidth={2.4} aria-hidden="true" /> : null}
            {item.onGoogle ? t("onGoogle") : ts("onlyHere")}
          </span>
        ) : null}
      </div>
    </li>
  );
}

export function ServiceCards({ items, offers, connected, addIsMain }: { items: OfferItem[]; offers: OffersState; connected: boolean; addIsMain: boolean }) {
  const ts = useTranslations("app.ofertas.services");
  const { search, setSearch, canStore, open } = offers;
  const [view, setView] = useState<ServiceView>("all");
  const views = SERVICE_VIEWS.filter((v) => v === "all" || ((connected || v !== "onlyHere") && servicesIn(items, v).length > 0));
  const current = views.includes(view) ? view : "all";
  const visible = servicesIn(items, current, search);
  return (
    <section className="sv-list" aria-labelledby="sv-list">
      <div className="sv-list-head">
        <h2 className="oml-h2" id="sv-list">
          {ts("listTitle")}
        </h2>
        <div className="sv-list-tools">
          {views.length > 1 ? (
            <div className="oml-seg" role="group" aria-label={ts("viewLabel")}>
              {views.map((v) => (
                <button key={v} type="button" aria-pressed={current === v} onClick={() => setView(v)}>
                  {ts(`views.${v}`, { n: servicesIn(items, v).length })}
                </button>
              ))}
            </div>
          ) : null}
          {items.length >= SEARCH_FROM ? <input className="oml-in oml-in-s sv-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ts("search")} aria-label={ts("search")} /> : null}
          {addIsMain ? null : (
            <button type="button" className="oml-btn2" aria-haspopup="dialog" onClick={() => open(null)} disabled={!canStore}>
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              {ts("add")}
            </button>
          )}
        </div>
      </div>
      {visible.length ? (
        <ul className="sv-cards">
          {visible.map((item) => (
            <ServiceCard key={item.id} item={item} connected={connected} open={open} disabled={!canStore} />
          ))}
        </ul>
      ) : (
        <p className="oml-s" role="status">
          {ts("noResults")}
        </p>
      )}
    </section>
  );
}
