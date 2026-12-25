"use client";

import { Download, ExternalLink, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import type { OfferItem } from "@/features/offers/model";
import { CopyButton } from "@/ui/app/copy-button";

import { photoFileName } from "./overview";
import { ProductPhoto } from "./product-photo";
import { ProductProblem } from "./product-problem";
import { useOpenDialog } from "./use-open-dialog";
import type { ProductsState } from "./use-products";

const GOOGLE_PROFILE = "https://business.google.com/";

export function PublishGuide({ products }: { products: ProductsState }) {
  const { guide, busy, closeGuide } = products;
  const titleId = useId();
  const panel = useOpenDialog(Boolean(guide));
  return (
    <dialog ref={panel} className="oml-dialog shelf-guide" aria-labelledby={titleId} onClose={closeGuide} onCancel={(event) => busy && event.preventDefault()}>
      {guide ? <GuideSteps item={guide} products={products} titleId={titleId} /> : null}
    </dialog>
  );
}

function GuideSteps({ item, products, titleId }: { item: OfferItem; products: ProductsState; titleId: string }) {
  const t = useTranslations("app.ofertas.products");
  const common = useTranslations("app.ofertas");
  const { busy, error, mark, edit, closeGuide } = products;
  return (
    <div className="shelf-form">
      <header className="shelf-dialog-top">
        <div>
          <h2 className="oml-h2 oml-h2-lg" id={titleId}>
            {t(item.onGoogle ? "guide.titleOn" : "guide.title", { name: item.name })}
          </h2>
          <p className="oml-p">{t("guide.lede")}</p>
        </div>
        <button type="button" className="oml-btn3" onClick={closeGuide} aria-label={common("close")}>
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </header>
      <ol className="shelf-steps">
        <li>
          <h3 className="oml-h3">{t("guide.openTitle")}</h3>
          <p className="oml-p">{t(item.onGoogle ? "guide.openTextOn" : "guide.openText")}</p>
          <a className="oml-btn2" href={GOOGLE_PROFILE} target="_blank" rel="noreferrer">
            {t("guide.openLink")}
            <ExternalLink size={15} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </li>
        <li>
          <h3 className="oml-h3">{t("guide.copyTitle")}</h3>
          <dl className="shelf-copy">
            <CopyRow label={t("guide.photo")} value={item.photo ? <ProductPhoto photo={item.photo} icon={22} /> : null}>
              {item.photo ? (
                <a className="oml-btn2 oml-sm" href={item.photo} download={photoFileName(item.name)}>
                  <Download size={16} strokeWidth={1.8} aria-hidden="true" />
                  {t("guide.download")}
                </a>
              ) : null}
            </CopyRow>
            {(["name", "price", "description"] as const).map((field) => (
              <CopyRow key={field} label={common(field)} value={item[field]}>
                {item[field] ? <CopyButton text={item[field]} label={t("guide.copy")} /> : null}
              </CopyRow>
            ))}
          </dl>
        </li>
        <li>
          <h3 className="oml-h3">{t("guide.markTitle")}</h3>
          <p className="oml-p">{t("guide.markText")}</p>
        </li>
      </ol>
      <ProductProblem error={error} />
      <footer className="shelf-dialog-end">
        <button type="button" className="oml-btn3" onClick={() => edit(item)} disabled={busy}>
          {common("edit")}
        </button>
        <div className="shelf-dialog-main">
          {item.onGoogle ? (
            <button type="button" className="oml-btn2" onClick={() => mark(item, false)} disabled={busy}>
              {t("guide.unmark")}
            </button>
          ) : (
            <button type="button" className="oml-btn" onClick={() => mark(item, true)} disabled={busy} aria-busy={busy}>
              {t("guide.mark")}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

function CopyRow({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  const t = useTranslations("app.ofertas.products");
  return (
    <div>
      <dt>{label}</dt>
      <dd data-empty={value ? undefined : ""}>{value || t("guide.empty")}</dd>
      {children}
    </div>
  );
}
