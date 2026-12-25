"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { DESCRIPTION_MAX } from "@/features/offers/model";
import { PHOTO_TYPES } from "@/features/posts/images/photo-shrink";

import { GooglePreview } from "./google-preview";
import { ProductPhoto } from "./product-photo";
import { ProductProblem } from "./product-problem";
import { useOpenDialog } from "./use-open-dialog";
import type { ProductDraft, ProductsState } from "./use-products";

export function ProductDialog({ products, businessName }: { products: ProductsState; businessName: string }) {
  const { draft, busy, closeDraft } = products;
  const titleId = useId();
  const panel = useOpenDialog(Boolean(draft));
  return (
    <dialog ref={panel} className="oml-dialog shelf-dialog" aria-labelledby={titleId} onClose={closeDraft} onCancel={(event) => busy && event.preventDefault()}>
      {draft ? <ProductForm draft={draft} products={products} businessName={businessName} titleId={titleId} /> : null}
    </dialog>
  );
}

function ProductForm({ draft, products, businessName, titleId }: { draft: ProductDraft; products: ProductsState; businessName: string; titleId: string }) {
  const t = useTranslations("app.ofertas.products");
  const common = useTranslations("app.ofertas");
  const placeholder = useTranslations("app.offers")("pricePlaceholder");
  const { busy, error, confirmRemoval, change, save, remove, closeDraft } = products;
  return (
    <form className="shelf-form" onSubmit={save} noValidate>
      <header className="shelf-dialog-top">
        <h2 className="oml-h2 oml-h2-lg" id={titleId}>
          {t(draft.id ? "editTitle" : "newTitle")}
        </h2>
        <button type="button" className="oml-btn3" onClick={closeDraft} aria-label={common("close")}>
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </header>
      <div className="shelf-form-columns">
        <div className="shelf-form-fields">
          <PhotoField draft={draft} products={products} />
          <label className="oml-lb">
            {common("name")}
            <input className="oml-in" value={draft.name} onChange={(event) => change({ name: event.target.value })} aria-invalid={error === "nome_vazio" || error === "nome_longo" || undefined} required autoFocus />
          </label>
          <label className="oml-lb">
            {common("priceOptional")}
            <input className="oml-in" value={draft.price} onChange={(event) => change({ price: event.target.value })} placeholder={placeholder} />
            <span className="oml-hint">{t("priceHint")}</span>
          </label>
          <label className="oml-lb">
            {common("description")}
            <textarea className="oml-in" rows={4} value={draft.description} onChange={(event) => change({ description: event.target.value })} />
            <span className="oml-hint">{t("descriptionCount", { n: [...draft.description.trim()].length, max: DESCRIPTION_MAX })}</span>
          </label>
        </div>
        <div className="shelf-form-preview" aria-hidden="true">
          <p className="oml-s">{t("previewTitle")}</p>
          <GooglePreview product={draft} businessName={businessName} layout="tall" />
        </div>
      </div>
      <ProductProblem error={error} />
      <footer className="shelf-dialog-end">
        {draft.id ? (
          <button type="button" className="oml-btn3 oml-bad" onClick={remove} disabled={busy}>
            {common(confirmRemoval ? "removeConfirm" : "remove")}
          </button>
        ) : null}
        <div className="shelf-dialog-main">
          <button type="button" className="oml-btn3" onClick={closeDraft} disabled={busy}>
            {common("cancel")}
          </button>
          <button type="submit" className="oml-btn" disabled={busy} aria-busy={busy}>
            {common(busy ? "saving" : "save")}
          </button>
        </div>
      </footer>
    </form>
  );
}

function PhotoField({ draft, products }: { draft: ProductDraft; products: ProductsState }) {
  const t = useTranslations("app.ofertas.products");
  const { busy, change, choosePhoto } = products;
  return (
    <div className="shelf-photo-field">
      <label className="shelf-photo-pick" data-filled={draft.photo ? "" : undefined}>
        <input
          className="cx-only-reader"
          type="file"
          accept={PHOTO_TYPES.join(",")}
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) choosePhoto(file);
          }}
        />
        <span className="shelf-thumb">
          <ProductPhoto photo={draft.photo} icon={22} />
        </span>
        <span className="shelf-photo-text">
          <strong>{t(draft.photo ? "photoChange" : "photoAdd")}</strong>
          <small>{t("photoHint")}</small>
        </span>
      </label>
      {draft.photo ? (
        <button type="button" className="oml-btn3 oml-sm" onClick={() => change({ photo: null, file: null })} disabled={busy}>
          {t("photoRemove")}
        </button>
      ) : null}
    </div>
  );
}
