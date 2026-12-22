"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { DESCRIPTION_MAX, type OfferKind } from "@/features/offers/model";

import type { OffersState } from "./use-offers";

export function OfferDialog({ tipo, offers, showGoogle, titleId }: { tipo: OfferKind; offers: OffersState; showGoogle: boolean; titleId: string }) {
  const t = useTranslations("app.ofertas");
  const tOffers = useTranslations("app.offers");
  const tt = useTranslations(`app.ofertas.${tipo}`);
  const { editing, setEditing, confirmRemoval, error, busy, close, save, remove } = offers;
  const panel = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = panel.current;
    if (!d) return;
    if (editing && !d.open) d.showModal();
    if (!editing && d.open) d.close();
  }, [editing]);

  return (
    <dialog ref={panel} className="oml-dialog cx-offers-dialog" aria-labelledby={titleId} onClose={() => setEditing(null)} onCancel={(e) => busy && e.preventDefault()}>
      {editing ? (
        <form className="oml-col cx-offers-form" onSubmit={save} noValidate>
          <div className="oml-row oml-sp cx-offers-form-top">
            <div className="oml-col cx-offers-form-title">
              <h2 className="oml-h2" id={titleId}>
                {editing.id ? tt("editTitle") : tt("newTitle")}
              </h2>
              {showGoogle ? <p className="oml-s">{editing.onGoogle ? t("onGoogle") : t("notOnGoogle")}</p> : null}
            </div>
            <button type="button" className="oml-btn3 cx-offers-close" onClick={close} aria-label={t("close")}>
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          <label className="oml-lb">
            {t("name")}
            <input className="oml-in" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required autoFocus />
          </label>
          <label className="oml-lb">
            {t("description")}
            <textarea className="oml-in" rows={3} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <span className="oml-hint">{t("charCount", { n: [...editing.description.trim()].length, max: DESCRIPTION_MAX })}</span>
          </label>
          <details className="cx-offers-more" open={Boolean(editing.price) || undefined}>
            <summary>{t("priceOptional")}</summary>
            <label className="oml-lb cx-offers-price">
              {t("price")}
              <span className="oml-hint">{tt("priceHint")}</span>
              <input className="oml-in" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} placeholder={tOffers("pricePlaceholder")} />
            </label>
          </details>
          {error ? (
            <p className="oml-s oml-bad" role="alert">
              {t(`erros.${error}`)}
            </p>
          ) : null}
          <div className="oml-row oml-sp cx-offers-form-footer">
            {editing.id ? (
              <button type="button" className="oml-btn3 oml-bad" onClick={remove} disabled={busy}>
                {busy && confirmRemoval ? t("removing") : confirmRemoval ? t("removeConfirm") : t("remove")}
              </button>
            ) : (
              <span />
            )}
            <div className="oml-row">
              <button type="button" className="oml-btn3" onClick={close} disabled={busy}>
                {t("cancel")}
              </button>
              <button type="submit" className="oml-btn" disabled={busy}>
                {busy && !confirmRemoval ? t("saving") : t("save")}
              </button>
            </div>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
