import { attribute, jsonLdObjects, meta, tags, title, visibleText } from "./analyze";

export const PRODUCT_FIELDS = ["name", "image", "price", "availability"] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];

export type ProductPage = {
  name: string | null;
  price: string | null;
  currency: string | null;
  inStock: boolean | null;
  structured: boolean;
  missing: ProductField[];
  breadcrumb: boolean;
};

type Obj = Record<string, unknown>;
type ProductData = { name: string | null; image: boolean; price: string | null; currency: string | null; availability: string | null };

export const PRODUCT_PATH = /\/(products?|produtos?|productos?|item|dp|p)\/[^/]+\/?$|\/[^/]+\/p\/?$/i;
export const CART = /\/cart\/add|add[-_ ]?to[-_ ]?(cart|bag|basket)|buy now|comprar (agora|ahora)|adicionar (ao carrinho|à sacola)|(añadir|agregar) al carrito/i;
const SOLD_OUT = /OutOfStock|SoldOut|Discontinued/i;

const objects = (v: unknown): Obj[] => [v].flat().filter((o): o is Obj => !!o && typeof o === "object");
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const isKind = (o: Obj, kind: RegExp) => [o["@type"]].flat().some((type) => kind.test(String(type)));

function productObjects(html: string): Obj[] {
  const all = jsonLdObjects(html);
  return [...all, ...all.flatMap((o) => objects(o.mainEntity))].filter((o) => isKind(o, /^(https?:\/\/schema\.org\/)?Product(Group)?$/));
}

function offersOf(product: Obj): Obj[] {
  const direct = [product, ...objects(product.hasVariant)].flatMap((o) => objects(o.offers));
  return [...direct, ...direct.flatMap((offer) => objects(offer.offers))];
}

function fromJsonLd(product: Obj): ProductData {
  const offers = offersOf(product);
  const prices = [...offers, ...offers.flatMap((offer) => objects(offer.priceSpecification))];
  const priced = prices.find((offer) => text(offer.price) ?? text(offer.lowPrice));
  return {
    name: text(product.name),
    image: [product, ...objects(product.hasVariant)].some((o) => [o.image].flat().some(Boolean)),
    price: priced ? (text(priced.price) ?? text(priced.lowPrice)) : null,
    currency: priced ? text(priced.priceCurrency) : null,
    availability: offers.map((offer) => text(offer.availability)).find(Boolean) ?? null,
  };
}

const MICRODATA = /itemtype\s*=\s*["']https?:\/\/schema\.org\/Product["']/i;

function fromMicrodata(html: string): ProductData | null {
  if (!MICRODATA.test(html)) return null;
  const marked = html.match(/<[a-z][^>]*\sitemprop\s*=[^>]*>/gi) ?? [];
  const prop = (name: string) => marked.find((tag) => (attribute(tag, "itemprop") ?? "").toLowerCase().split(/\s+/).includes(name));
  const value = (name: string) => {
    const tag = prop(name);
    return tag ? (attribute(tag, "content") ?? attribute(tag, "href") ?? attribute(tag, "src")) : null;
  };
  return {
    name: prop("name") ? (value("name") ?? heading(html)) : null,
    image: Boolean(prop("image")),
    price: value("price") ?? value("lowPrice") ?? (prop("price") ? "" : null),
    currency: value("priceCurrency"),
    availability: value("availability"),
  };
}

function heading(html: string): string | null {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  return (h1 ? visibleText(h1[1] ?? "") : "") || title(html);
}

function dataOf(html: string, onProductPath: boolean): ProductData | null {
  const products = productObjects(html);
  if (products.length === 1 || (products.length > 1 && onProductPath)) return fromJsonLd(products[0]!);
  return products.length ? null : fromMicrodata(html);
}

export function hasBreadcrumb(html: string): boolean {
  return jsonLdObjects(html).some((o) => isKind(o, /BreadcrumbList$/) || objects(o.breadcrumb).some((b) => isKind(b, /BreadcrumbList$/))) || /itemtype\s*=\s*["']https?:\/\/schema\.org\/BreadcrumbList["']/i.test(html);
}

export function readProductPage(html: string, url: string): ProductPage | null {
  const { pathname } = new URL(url);
  if (!html || pathname === "/") return null;
  const onProductPath = PRODUCT_PATH.test(pathname);
  const sells = CART.test(html);
  const data = dataOf(html, onProductPath);
  const shared = (meta(html, "og:type") ?? "").toLowerCase().endsWith("product");
  const sold = data ? data.price !== null || sells || onProductPath : onProductPath && sells;
  if (!shared && !sold) return null;
  const missing = PRODUCT_FIELDS.filter((field) => !data || data[field] === null || data[field] === false);
  return {
    name: data?.name || heading(html),
    price: data?.price || meta(html, "product:price:amount") || null,
    currency: data?.currency || meta(html, "product:price:currency") || null,
    inStock: data?.availability ? !SOLD_OUT.test(data.availability) : null,
    structured: data !== null,
    missing,
    breadcrumb: hasBreadcrumb(html),
  };
}

export function anchors(html: string): Array<{ href: string; label: string }> {
  return [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((match) => ({ href: attribute(tags(match[0], "a")[0] ?? "", "href") ?? "", label: visibleText(match[1] ?? "") }));
}
