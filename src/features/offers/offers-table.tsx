"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { filter, summarize, type OfferKind } from "@/features/offers/model";

import type { Delivery, GoogleServices } from "./use-google-services";
import type { OffersState } from "./use-offers";

export function OffersTable({ tipo, offers, services, idGoogle, googleRating }: { tipo: OfferKind; offers: OffersState; services: GoogleServices; idGoogle: string; googleRating: ReactNode }) {
  const t = useTranslations("app.ofertas");
  const tt = useTranslations(`app.ofertas.${tipo}`);
  const { items, search, setSearch, canStore, open } = offers;
  const { showGoogle, comGoogle, delivery, googleBusy, prepareSubmit } = services;
  const summary = summarize(items);
  const visible = filter(items, search);
  return (
    <section className="oml-card" aria-label={tt("title")}>
      <div className="oml-row oml-sp">
        <span className="oml-s cx-offers-n">
          {[
            tt("count", { n: visible.length }),
            showGoogle ? t("statOnGoogle", { n: summary.onGoogle }) : null,
            summary.withoutDescription ? t("statNoDescription", { n: summary.withoutDescription }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <input
          className="oml-in cx-offers-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tt("search")}
          aria-label={tt("search")}
        />
      </div>
      {visible.length ? (
        <div className="oml-t-scroll" role="region" tabIndex={0} aria-label={tt("title")}>
          <table className="oml-t">
            <thead>
              <tr>
                <th scope="col">{t("colName")}</th>
                <th scope="col">{t("colPrice")}</th>
                {showGoogle ? <th scope="col">{t("colGoogle")}</th> : null}
                <th scope="col">
                  <span className="cx-only-reader">{t("edit")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="cx-offers-name">
                        <span className="cx-offers-name-title">{item.name}</span>
                        {item.description ? (
                          <span className="oml-s cx-offers-desc">{item.description}</span>
                        ) : (
                          <span className="oml-s oml-warn cx-offers-desc">{t("noDescription")}</span>
                        )}
                    </div>
                  </td>
                  <td className="oml-s cx-offers-price">{item.price || t("noPrice")}</td>
                  {showGoogle ? <td className={item.onGoogle ? "oml-s oml-ok" : "oml-s"}>{item.onGoogle ? t("onGoogle") : t("notOnGoogle")}</td> : null}
                  <td className="cx-offers-action">
                    <button
                      type="button"
                      className="oml-btn3 oml-sm"
                      aria-haspopup="dialog"
                      aria-label={t("editLabel", { name: item.name })}
                      onClick={() => open(item)}
                      disabled={!canStore}
                    >
                      {t("edit")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="oml-s">{tt("noResults")}</p>
      )}
      {tipo === "services" && summary.offGoogle && !delivery ? (
        <div className="oml-row cx-offers-footer">
          <button
            type="button"
            className="oml-btn2 oml-sm"
            disabled={!comGoogle || googleBusy}
            aria-busy={googleBusy}
            aria-describedby={idGoogle}
            onClick={prepareSubmit}
            data-offers-send-google=""
          >
            {t("sendToGoogle", { n: summary.offGoogle })}
          </button>
          <span className="oml-s">{tt("sendHint")}</span>
        </div>
      ) : null}
      {delivery ? <DeliveryConfirm delivery={delivery} services={services} /> : null}
      <p className="oml-s" id={idGoogle}>
        {googleRating}
      </p>
    </section>
  );
}

function DeliveryConfirm({ delivery, services }: { delivery: Delivery; services: GoogleServices }) {
  const t = useTranslations("app.ofertas");
  const { googleBusy, confirmSend, setDelivery } = services;
  return (
    <div className="oml-col cx-offers-send" data-offers-confirm-google="">
      <h2 className="oml-h3">{t("sendConfirmTitle", { n: delivery.novos.length, name: delivery.negocio.nome })}</h2>
      <ul className="cx-offers-send-list">
        {delivery.novos.map((s, idx) => (
          <li key={`${s.nome}-${idx}`}>
            <strong>{s.nome}</strong>
            {s.descricao ? <span className="oml-s"> · {s.descricao}</span> : null}
          </li>
        ))}
      </ul>
      <p className="oml-s">{t("sendConfirmText", { n: delivery.servicos.length - delivery.novos.length, structured: delivery.estruturados })}</p>
      <div className="oml-row">
        <button type="button" className="oml-btn" disabled={googleBusy} aria-busy={googleBusy} onClick={() => confirmSend(delivery)} data-offers-confirm-send="">
          {googleBusy ? t("sending") : t("sendConfirm")}
        </button>
        <button type="button" className="oml-btn3" disabled={googleBusy} onClick={() => setDelivery(null)}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
