import { Check, ChevronRight, House, RotateCcw, ShoppingBag, Truck, X } from "lucide-react";

import type { ProductSample } from "./analyze";
import { missingFields, stateAttr } from "./fixes";
import { PRODUCT_FIELDS } from "./product-page";
import { previewParts, SiteWindow, type PreviewProps } from "./site-window";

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

export function ShopPreview({ sample, ...preview }: PreviewProps & { sample: ProductSample | null }) {
  const { site, checks, t, language } = preview;
  const parts = previewParts(preview);
  const { checkOf, seen, gain, slot } = parts;
  const empty = checks.length === 0;
  const name = sample?.name ?? t("sampleProduct");
  const price = priceOf(sample, language);
  const lostData = missingFields(checkOf("product"));
  const lostPolicies = missingFields(checkOf("policies"));
  const fact = (key: string, label: string, lost: boolean) => {
    const Mark = lost ? X : Check;
    return (
      <span key={key} className="site-fact" data-missing={lost ? "" : undefined}>
        {empty ? null : <Mark className="site-mark" size={13} strokeWidth={2.5} aria-hidden="true" />}
        {label}
      </span>
    );
  };

  return (
    <SiteWindow site={site} label={t("shopPreviewLabel")} empty={empty} parts={parts}>
      {slot(
        "breadcrumb",
        "site-crumbs",
        <>
          <House size={14} strokeWidth={1.8} aria-hidden="true" />
          <ChevronRight size={13} strokeWidth={2} aria-hidden="true" />
          <span className="site-crumb">{name}</span>
          <span className="site-seen">{seen("breadcrumb")}</span>
          {gain("breadcrumb")}
        </>,
      )}
      <div className="site-body">
        {slot(
          "product",
          "site-product",
          <>
            <ProductPicture />
            <span className="site-slot-line">
              <span className="site-seen">{seen("product")}</span>
              {gain("product")}
            </span>
            <span className="site-product-data">{PRODUCT_FIELDS.map((field) => fact(field, t(`productLabel.${field}`), lostData.includes(field)))}</span>
          </>,
        )}
        <div className="site-intro">
          <p className="site-name">{name}</p>
          {price ? (
            <p className="site-price">
              {price}
              {sample?.inStock === null || sample?.inStock === undefined ? null : <span data-stock={sample.inStock ? "in" : "out"}>{t(sample.inStock ? "inStock" : "soldOut")}</span>}
            </p>
          ) : (
            <i className="site-line" aria-hidden="true" />
          )}
          <span className="site-buy" aria-hidden="true">
            <ShoppingBag size={15} strokeWidth={1.9} />
            <i />
          </span>
          {slot(
            "copy",
            "site-copy",
            <>
              <span className="site-paragraph" data-state={stateAttr(checkOf("copy"))} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="site-slot-line">
                <span className="site-seen">{seen("copy")}</span>
                {gain("copy")}
              </span>
            </>,
          )}
        </div>
      </div>
      {slot(
        "policies",
        "site-contact",
        <>
          {empty ? <span className="site-seen">{t("short.policies")}</span> : null}
          {POLICIES.filter(() => !empty).map(({ field, icon: Icon }) => {
            const lost = lostPolicies.includes(field);
            const Mark = lost ? X : Check;
            return (
              <span key={field} className="site-fact" data-missing={lost ? "" : undefined}>
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                {t(lost ? `policyMissing.${field}` : `policyLabel.${field}`)}
                <Mark className="site-mark" size={13} strokeWidth={2.5} aria-hidden="true" />
              </span>
            );
          })}
          {gain("policies")}
        </>,
      )}
    </SiteWindow>
  );
}
