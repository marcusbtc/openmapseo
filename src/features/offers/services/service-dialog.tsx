"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import { SERVICE_DESCRIPTION_MAX } from "@/platform/google-business/listing";
import Link from "@/ui/app/link";

import type { OffersState } from "../use-offers";

import { useModal } from "../use-modal";

export function ServiceDialog({ offers, connected, titleId }: { offers: OffersState; connected: boolean; titleId: string }) {
  const t = useTranslations("app.ofertas");
  const ts = useTranslations("app.ofertas.services");
  const { editing, setEditing, confirmRemoval, error, busy, close, save, remove } = offers;
  const panel = useModal(editing !== null);
  const length = [...(editing?.description.trim() ?? "")].length;
  const tooLong = length > SERVICE_DESCRIPTION_MAX;

  return (
    <dialog ref={panel} className="oml-dialog sv-dialog" aria-labelledby={titleId} onClose={() => setEditing(null)} onCancel={(e) => busy && e.preventDefault()}>
      {editing ? (
        <form className="oml-form" onSubmit={save} noValidate>
          <div className="sv-dialog-top">
            <h2 className="oml-h2" id={titleId}>
              {editing.id ? ts("editTitle") : ts("newTitle")}
            </h2>
            <button type="button" className="sv-pencil" onClick={close} aria-label={t("close")}>
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          {connected && editing.onGoogle ? (
            <p className="oml-notice">
              <span>
                {ts("editOnGoogle")} <Link href="/app/profile">{ts("editOnGoogleLink")}</Link>
              </span>
            </p>
          ) : null}
          <label className="oml-lb">
            {t("name")}
            <input className="oml-in" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder={ts("namePlaceholder")} required autoFocus />
          </label>
          <label className="oml-lb">
            {t("description")}
            <textarea className="oml-in" rows={4} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder={ts("descriptionPlaceholder")} />
            <span className={tooLong ? "oml-hint oml-bad" : "oml-hint"}>{ts(tooLong ? "descriptionLong" : "descriptionCount", { n: length, max: SERVICE_DESCRIPTION_MAX })}</span>
          </label>
          <label className="oml-lb">
            {t("priceOptional")}
            <input className="oml-in" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} placeholder={ts("pricePlaceholder")} />
            <span className="oml-hint">{ts("priceHint")}</span>
          </label>
          {error ? (
            <p className="oml-notice" data-tone="bad" role="alert">
              {t(`erros.${error}`)}
            </p>
          ) : null}
          <div className="sv-dialog-foot">
            {editing.id ? (
              <button type="button" className="oml-btn3 oml-bad" onClick={remove} disabled={busy}>
                {busy && confirmRemoval ? t("removing") : confirmRemoval ? t("removeConfirm") : t("remove")}
              </button>
            ) : null}
            <span className="sv-dialog-actions">
              <button type="button" className="oml-btn3" onClick={close} disabled={busy}>
                {t("cancel")}
              </button>
              <button type="submit" className="oml-btn" disabled={busy}>
                {busy && !confirmRemoval ? t("saving") : t("save")}
              </button>
            </span>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
