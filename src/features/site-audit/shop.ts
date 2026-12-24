import {
  checkHttps,
  checkSpeed,
  FILE,
  jsonLdObjects,
  links,
  meta,
  normalize,
  rating,
  stateFromFraction,
  withoutWww,
  type CheckResult,
  type ParsedPage,
  type ShopAudit,
  type ShopCheckId,
  type Speed,
} from "./analyze";
import { anchors, CART, PRODUCT_FIELDS, PRODUCT_PATH, readProductPage, type ProductPage } from "./product-page";

export type SoldPage = { page: ParsedPage; product: ProductPage };

const LISTING_PATH = /\/(collections?|categor(y|ies|ias?)|product-category|categoria-produto|shop|store|loja|tienda|departamentos?|products?|produtos?|productos?)(\/|$)/i;
const CART_PATH = /\/(cart|basket|checkout|carrinho|sacola|carrito)(\/|$)/i;
const SHIPPING = /\bfrete\b|\benvios?\b|\bentregas?\b|\bshipping\b|\bdelivery\b|\bdespachos?\b/;
const RETURNS = /\btrocas\b|politica de troca|devoluc|\breturns?\b|\brefunds?\b|reembols|\bcambios\b|\bexchanges?\b/;
const POLICY_LABEL_MAX = 60;

export function soldPages(pages: readonly ParsedPage[]): SoldPage[] {
  const seen = new Set<string>();
  return pages.flatMap((page) => {
    const product = page.status > 0 && page.status < 400 && !seen.has(page.url) ? readProductPage(page.html, page.url) : null;
    seen.add(page.url);
    return product ? [{ page, product }] : [];
  });
}

function innerLinks(pages: readonly ParsedPage[]): string[] {
  const home = pages[0];
  if (!home) return [];
  const host = withoutWww(new URL(home.url).hostname);
  const read = new Set(pages.map((page) => new URL(page.url).pathname.replace(/\/$/, "")));
  const found = new Map<string, string>();
  for (const link of pages.flatMap((page) => links(page.html, page.url))) {
    const url = new URL(link);
    const path = url.pathname.replace(/\/$/, "");
    if (withoutWww(url.hostname) !== host || !path || FILE.test(path) || read.has(path)) continue;
    const key = PRODUCT_PATH.test(path) ? path.replace(/^\/collections\/[^/]+(?=\/products\/)/i, "") : path;
    if (!found.has(key)) found.set(key, `${url.origin}${url.pathname}`);
  }
  return [...found.values()];
}

const pathOf = (url: string) => new URL(url).pathname;

export function listingLinks(pages: readonly ParsedPage[]): string[] {
  return innerLinks(pages).filter((link) => LISTING_PATH.test(pathOf(link)) && !PRODUCT_PATH.test(pathOf(link)));
}

export function productLinks(pages: readonly ParsedPage[]): string[] {
  const inner = innerLinks(pages);
  const named = inner.filter((link) => PRODUCT_PATH.test(pathOf(link)));
  if (named.length) return named;
  const sells = pages.some((page) => CART.test(page.html) || links(page.html, page.url).some((link) => CART_PATH.test(pathOf(link))));
  return sells ? inner.filter((link) => /^[^/]*-[^/]*-[^/]*$/.test(pathOf(link).split("/").filter(Boolean).at(-1) ?? "") && !LISTING_PATH.test(pathOf(link))) : [];
}

export function checkProduct(sold: readonly SoldPage[]): CheckResult<"product"> {
  const structured = sold.filter(({ product }) => product.structured);
  if (!structured.length) return { id: "product", state: "falta", detail: "productMissing", values: { missing: PRODUCT_FIELDS.join(",") } };
  if (structured.length < sold.length) return { id: "product", state: "parcial", detail: "productSome", values: { found: structured.length, total: sold.length } };
  const missing = PRODUCT_FIELDS.filter((field) => sold.some(({ product }) => product.missing.includes(field)));
  return missing.length ? { id: "product", state: "parcial", detail: "productIncomplete", values: { missing: missing.join(",") } } : { id: "product", state: "ok", detail: "productOk" };
}

function declaresPolicy(html: string, field: "shippingDetails" | "hasMerchantReturnPolicy"): boolean {
  return jsonLdObjects(html).some((o) => o[field] || [o.offers].flat().some((offer) => !!offer && typeof offer === "object" && (offer as Record<string, unknown>)[field]));
}

export function checkPolicies(pages: readonly ParsedPage[]): CheckResult<"policies"> {
  const labels = pages.flatMap((page) => anchors(page.html)).map(({ href, label }) => normalize(`${label.length > POLICY_LABEL_MAX ? "" : label} ${href.replace(/^https?:\/\/[^/]+/i, "")}`));
  const missing = [
    !labels.some((label) => SHIPPING.test(label)) && !pages.some((page) => declaresPolicy(page.html, "shippingDetails")) && "shipping",
    !labels.some((label) => RETURNS.test(label)) && !pages.some((page) => declaresPolicy(page.html, "hasMerchantReturnPolicy")) && "returns",
  ].filter((item): item is "shipping" | "returns" => item !== false);
  const state = stateFromFraction(2 - missing.length, 2);
  return { id: "policies", state, detail: missing.length ? "policiesMissing" : "policiesOk", values: { missing: missing.join(",") } };
}

export function checkCopy(sold: readonly SoldPage[], home: ParsedPage): CheckResult<"copy"> {
  const descriptions = sold.map(({ page }) => normalize(meta(page.html, "description") ?? ""));
  const shared = normalize(meta(home.html, "description") ?? "");
  const own = descriptions.filter((text) => text && text !== shared && descriptions.filter((other) => other === text).length === 1).length;
  const state = stateFromFraction(own, sold.length);
  return { id: "copy", state, detail: state === "ok" ? "copyOk" : "copyMissing", values: { found: own, total: sold.length } };
}

export function checkBreadcrumb(sold: readonly SoldPage[]): CheckResult<"breadcrumb"> {
  const state = stateFromFraction(sold.filter(({ product }) => product.breadcrumb).length, sold.length);
  return { id: "breadcrumb", state, detail: state === "ok" ? "breadcrumbOk" : "breadcrumbMissing" };
}

export function auditShop({ pages, products, speed }: { pages: readonly ParsedPage[]; products: readonly ParsedPage[]; speed: Speed | null }): ShopAudit | null {
  const everyPage = [...pages, ...products];
  const sold = soldPages(everyPage);
  const first = sold[0];
  const home = pages[0];
  if (!first || !home) return null;
  const checks: CheckResult<ShopCheckId>[] = [checkProduct(sold), checkPolicies(everyPage), checkCopy(sold, home), checkBreadcrumb(sold), checkSpeed(speed), checkHttps(home)];
  const { name, price, currency, inStock } = first.product;
  return { score: rating(checks, "shop"), checks, products: sold.length, sample: { url: first.page.url, name, price, currency, inStock } };
}
