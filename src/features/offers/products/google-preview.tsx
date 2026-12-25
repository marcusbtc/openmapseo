"use client";

import { useTranslations } from "next-intl";

import { ProductPhoto } from "./product-photo";

type Shown = { name: string; description: string; price: string; photo?: string | null };

export function GooglePreview({ product, businessName, layout = "wide", blank = false }: { product: Shown; businessName: string; layout?: "wide" | "tall"; blank?: boolean }) {
  const t = useTranslations("app.ofertas.products");
  return (
    <article className="shelf-google" data-layout={layout} data-blank={blank ? "" : undefined}>
      <div className="shelf-google-photo" data-missing={product.photo ? undefined : ""}>
        {product.photo ? (
          <ProductPhoto photo={product.photo} icon={26} />
        ) : (
          <span>
            <ProductPhoto photo={null} icon={26} />
            {t("previewPhoto")}
          </span>
        )}
      </div>
      <div className="shelf-google-text">
        <h3 className="shelf-google-name" data-missing={product.name.trim() ? undefined : ""}>
          {product.name.trim() || t("previewName")}
        </h3>
        {product.price.trim() ? <p className="shelf-google-price">{product.price}</p> : null}
        <p className="shelf-google-about" data-missing={product.description.trim() ? undefined : ""}>
          {product.description.trim() || t("previewDescription")}
        </p>
        <p className="shelf-google-by">{businessName}</p>
      </div>
    </article>
  );
}
