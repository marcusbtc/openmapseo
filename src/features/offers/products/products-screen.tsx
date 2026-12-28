"use client";

import { useTranslations } from "next-intl";

import { BusinessSelect } from "@/features/businesses/business-select";
import type { OfferItem } from "@/features/offers/model";
import { PageHeader } from "@/ui/app/page-header";
import { useCanWrite, WriterOnly } from "@/ui/app/writer";

import { productsOverview } from "./overview";
import { ProductCards } from "./product-cards";
import { ProductDialog } from "./product-dialog";
import { ProductsHero } from "./products-hero";
import { PublishGuide } from "./publish-guide";
import { useProducts, type ProductsState } from "./use-products";

type Props = { products: OfferItem[]; businessId: string | null; businessName: string; sample: boolean; unreadable: boolean };

export function ProductsScreen({ products: saved, businessId, businessName, sample, unreadable }: Props) {
  const t = useTranslations("app.ofertas.products");
  const common = useTranslations("app.ofertas");
  const products = useProducts({ businessId, products: saved, sample });
  const canWrite = useCanWrite();
  const overview = productsOverview(products.items);
  return (
    <div className="oml-page" data-type="products">
      <PageHeader title={t("title")} lede={t("lede", { name: businessName })}>
        <BusinessSelect />
        {overview.total && canWrite ? (
          <button type="button" className="oml-btn2" onClick={() => products.edit(null)} disabled={unreadable}>
            {t("add")}
          </button>
        ) : null}
      </PageHeader>
      {sample ? <p className="oml-s">{common("sampleNote")}</p> : null}
      {unreadable ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {common("unreadable")}
        </p>
      ) : null}
      <Notice products={products} />
      <ProductsHero overview={overview} products={products} businessName={businessName} locked={unreadable} />
      {overview.total ? <ProductCards overview={overview} products={products} locked={unreadable} /> : null}
      <ProductDialog products={products} businessName={businessName} />
      <PublishGuide products={products} />
    </div>
  );
}

function Notice({ products }: { products: ProductsState }) {
  const t = useTranslations("app.ofertas.products");
  const common = useTranslations("app.ofertas");
  const { notice, openGuide } = products;
  if (!notice) return null;
  if (notice.kind === "sample") {
    return (
      <p className="oml-notice" role="status">
        {common("sampleSave")}
      </p>
    );
  }
  return (
    <div className="oml-notice shelf-notice" data-tone={notice.kind === "published" ? "ok" : "warn"} role="status">
      <span>{t(`notice.${notice.kind}`, { name: notice.name })}</span>
      {notice.kind === "outdated" ? (
        <WriterOnly>
          <button type="button" className="oml-btn2 oml-sm" onClick={() => openGuide(notice.id)}>
            {t("notice.open")}
          </button>
        </WriterOnly>
      ) : null}
    </div>
  );
}
