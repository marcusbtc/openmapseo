"use client";

import { useTranslations } from "next-intl";

import type { GoogleServices } from "../use-google-services";

import { useModal } from "../use-modal";

export function DeliveryDialog({ services }: { services: GoogleServices }) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  const { delivery, googleBusy, confirmSend, setDelivery } = services;
  const panel = useModal(delivery !== null);
  return (
    <dialog ref={panel} className="oml-dialog sv-dialog" aria-labelledby="sv-send" onClose={() => setDelivery(null)} onCancel={(e) => googleBusy && e.preventDefault()}>
      {delivery ? (
        <div className="oml-form" data-offers-confirm-google="">
          <h2 className="oml-h2" id="sv-send">
            {t("sendConfirmTitle", { n: delivery.newServices.length, name: delivery.business.name })}
          </h2>
          <ul className="sv-rows sv-send">
            {delivery.newServices.map((service) => (
              <li key={service.name}>
                <strong>{service.name}</strong>
                {service.description ? <span>{service.description}</span> : <span className="oml-warn">{ts("sendNameOnly")}</span>}
              </li>
            ))}
          </ul>
          <p className="oml-s">{ts("sendText", { n: delivery.services.length - delivery.newServices.length, structured: delivery.structuredCount })}</p>
          <div className="sv-dialog-foot">
            <span className="sv-dialog-actions">
              <button type="button" className="oml-btn3" disabled={googleBusy} onClick={() => setDelivery(null)}>
                {t("cancel")}
              </button>
              <button type="button" className="oml-btn" disabled={googleBusy} aria-busy={googleBusy} onClick={() => confirmSend(delivery)} data-offers-confirm-send="">
                {googleBusy ? t("sending") : t("sendConfirm")}
              </button>
            </span>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
