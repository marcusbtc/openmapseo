import { ChevronRight, House, RotateCcw, ShoppingBag, Truck } from "lucide-react";

import type { ProductSample } from "./analyze";
import { missingFields, stateAttr } from "./fixes";
import { PRODUCT_FIELDS } from "./product-page";
import { Fact, Mark, previewParts, SiteWindow, Slot, type PreviewProps } from "./site-window";

const POLICIES = [
  { field: "shipping", icon: Truck },
  { field: "returns", icon: RotateCcw },
] as const;

function ProductPicture() {
  return (
    <svg className="site-product-art" viewBox="0 0 200 130" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <circle className="site-product-sun" cx="100" cy="64" r="50" />
      <path className="site-product-bag" d="M66 50h68l7 60H59z" />
      <path className="site-product-handle" d="M82 60V46a18 18 0 0 1 36 0v14" />
      <path className="site-product-fold" d="M59 110h82l-2-16H61z" />
    </svg>
  );
}

function priceOf(sample: ProductSample | null, language: string): string | null {
  if (!sample?.price) return null;
  const amount = Number(sample.price);
  if (!Number.isFinite(amount) || !/^[A-Z]{3}$/.test(sample.currency ?? "")) return [sample.currency, sample.price].filter(Boolean).join(" ");
  return amount.toLocaleString(language, { style: "currency", currency: sample.currency! });
}

function Price({ sample, t, language }: { sample: ProductSample | null } & Pick<PreviewProps, "t" | "language">) {
  const price = priceOf(sample, language);
  if (!price) return <i className="site-line" aria-hidden="true" />;
  const inStock = sample?.inStock ?? null;
  return (
    <p className="site-price">
      {price}
      {inStock === null ? null : <span data-stock={inStock ? "in" : "out"}>{t(inStock ? "inStock" : "soldOut")}</span>}
    </p>
  );
}

export function ShopPreview({ sample, ...preview }: PreviewProps & { sample: ProductSample | null }) {
  const { site, t, language } = preview;
  const parts = previewParts(preview);
  const { empty, checks, seen, gain, line } = parts;
  const name = sample?.name ?? t("sampleProduct");
  const lostData = missingFields(checks.get("product"));
  const lostPolicies = missingFields(checks.get("policies"));

  return (
    <SiteWindow site={site} label={t("shopPreviewLabel")} parts={parts}>
      <Slot id="breadcrumb" className="site-crumbs" parts={parts}>
        <House size={14} strokeWidth={1.8} aria-hidden="true" />
        <ChevronRight size={13} strokeWidth={2} aria-hidden="true" />
        <span className="site-crumb">{name}</span>
        {seen("breadcrumb")}
        {gain("breadcrumb")}
      </Slot>
      <div className="site-body">
        <Slot id="product" className="site-product" parts={parts}>
          <ProductPicture />
          {line("product")}
          <span className="site-product-data">
            {PRODUCT_FIELDS.map((field) => (
              <Fact key={field} lost={lostData.includes(field)}>
                {empty ? null : <Mark lost={lostData.includes(field)} />}
                {t(`productLabel.${field}`)}
              </Fact>
            ))}
          </span>
        </Slot>
        <div className="site-intro">
          <p className="site-name">{name}</p>
          <Price sample={sample} t={t} language={language} />
          <span className="site-buy" aria-hidden="true">
            <ShoppingBag size={15} strokeWidth={1.9} />
            <i />
          </span>
          <Slot id="copy" className="site-copy" parts={parts}>
            <span className="site-paragraph" data-state={stateAttr(checks.get("copy"))} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {line("copy")}
          </Slot>
        </div>
      </div>
      <Slot id="policies" className="site-contact" parts={parts}>
        {empty
          ? seen("policies")
          : POLICIES.map(({ field, icon: Icon }) => (
              <Fact key={field} lost={lostPolicies.includes(field)}>
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                {t(lostPolicies.includes(field) ? `policyMissing.${field}` : `policyLabel.${field}`)}
                <Mark lost={lostPolicies.includes(field)} />
              </Fact>
            ))}
        {gain("policies")}
      </Slot>
    </SiteWindow>
  );
}
