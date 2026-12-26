import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pointsBack, resultOf, SHOP_CHECKS, type AuditResult, type CheckState, type ParsedPage, type ShopCheckId } from "./analyze";
import { auditSide } from "./reading";
import { readProductPage } from "./product-page";
import { readProducts, type SitePage } from "./read-site";
import type { LatestAudit } from "./run";
import { auditShop, listingLinks, productLinks, soldPages } from "./shop";

const SHOP = "https://bella.example";
const ld = (...objects: object[]) => objects.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("");
const offer = (values: object = {}) => ({ "@type": "Offer", price: "129.90", priceCurrency: "BRL", availability: "https://schema.org/InStock", ...values });
const product = (values: object = {}) => ({ "@context": "https://schema.org", "@type": "Product", name: "Linen Bag", image: "/bag.jpg", offers: offer(), ...values });
const CRUMBS = { "@type": "BreadcrumbList", itemListElement: [] };
const html = (body: string, description = "") => `<html><head><title>x</title><meta name="viewport" content="width=device-width">${description ? `<meta name="description" content="${description}">` : ""}</head><body>${body}</body></html>`;
const page = (path: string, body: string, description = ""): ParsedPage => ({ url: `${SHOP}${path}`, status: 200, html: html(body, description), ms: 200 });
const FOOTER = `<a href="/politica-de-frete">Prazo de entrega</a><a href="/trocas">Trocas e devoluções</a>`;
const FAST = { source: "psi", score: 95, lcpMs: 1200 } as const;

const stateOf = (audit: ReturnType<typeof auditShop>): Partial<Record<ShopCheckId, CheckState>> => Object.fromEntries((audit?.checks ?? []).map((check) => [check.id, check.state]));
const checkOf = (audit: ReturnType<typeof auditShop>, id: ShopCheckId) => audit?.checks.find((check) => check.id === id);

describe("online store: reading a product page", () => {
  it("reads name, price and stock from schema, inside @graph and in groups of variants", () => {
    const graph = readProductPage(html(ld({ "@graph": [product()] })), `${SHOP}/products/bag`);
    assert.deepEqual(graph, { name: "Linen Bag", price: "129.90", currency: "BRL", inStock: true, structured: true, missing: [], breadcrumb: false });
    const group = readProductPage(html(ld({ "@type": "ProductGroup", name: "Bag", hasVariant: [product({ offers: offer({ availability: "OutOfStock", price: 90 }) })] })), `${SHOP}/products/bag`);
    assert.deepEqual([group?.price, group?.inStock, group?.missing], ["90", false, []]);
    const range = readProductPage(html(ld(product({ offers: { "@type": "AggregateOffer", lowPrice: 10, priceCurrency: "USD" } }))), `${SHOP}/products/bag`);
    assert.deepEqual([range?.price, range?.missing], ["10", ["availability"]]);
  });

  it("reads microdata", () => {
    const body = `<div itemscope itemtype="https://schema.org/Product"><h1 itemprop="name">Mug</h1><img itemprop="image" src="/m.jpg"><span itemprop="price" content="35.00"></span><meta itemprop="priceCurrency" content="BRL"></div>`;
    const read = readProductPage(html(body), `${SHOP}/caneca-azul`);
    assert.deepEqual([read?.name, read?.price, read?.missing], ["Mug", "35.00", ["availability"]]);
  });

  it("knows a product page without schema by its address and its buy button", () => {
    const read = readProductPage(html(`<h1>Mug</h1><button>Adicionar ao carrinho</button>`), `${SHOP}/produto/caneca`);
    assert.deepEqual([read?.name, read?.structured, read?.missing.length], ["Mug", false, 4]);
  });

  it("does not take a category, the home page or a marked service for a product", () => {
    assert.equal(readProductPage(html(ld(product(), product({ name: "Mug" }))), `${SHOP}/colecao`), null);
    assert.equal(readProductPage(html(ld(product())), `${SHOP}/`), null);
    assert.equal(readProductPage(html(ld({ "@type": "Product", name: "Whitening", aggregateRating: { ratingValue: 5 } })), `${SHOP}/services/whitening`), null);
    assert.equal(readProductPage(html("<h1>Our products</h1>"), `${SHOP}/produtos/linha-a`), null);
  });
});

describe("online store: score", () => {
  it("gives 100 to a store that Google can read", () => {
    const products = [page("/products/bag", ld(product(), CRUMBS), "A linen bag for the beach."), page("/products/mug", ld(product({ name: "Mug" }), CRUMBS), "A blue mug for coffee.")];
    const audit = auditShop({ pages: [page("/", FOOTER, "Home things.")], products, speed: FAST });
    assert.deepEqual(stateOf(audit), { product: "ok", policies: "ok", copy: "ok", breadcrumb: "ok", speed: "ok", https: "ok" });
    assert.equal(audit?.score, 100);
    assert.deepEqual(audit?.sample, { url: `${SHOP}/products/bag`, name: "Linen Bag", price: "129.90", currency: "BRL", inStock: true });
  });

  it("names what is missing, and the points add up to 100", () => {
    const products = [page("/products/bag", ld(product({ offers: undefined, image: undefined })), "Same text."), page("/products/mug", ld(product({ name: "Mug" })), "Same text.")];
    const audit = auditShop({ pages: [page("/", `<a href="/trocas">Trocas</a>`)], products, speed: FAST });
    assert.deepEqual(stateOf(audit), { product: "parcial", policies: "parcial", copy: "falta", breadcrumb: "falta", speed: "ok", https: "ok" });
    assert.equal(checkOf(audit, "product")?.values?.missing, "image,price,availability");
    assert.equal(checkOf(audit, "policies")?.values?.missing, "shipping");
    assert.equal([...pointsBack(audit!.checks, "shop").values()].reduce((sum, n) => sum + n, 0), 100 - audit!.score);
  });

  it("tells a store with no product data from one with data on some pages", () => {
    const bare = page("/produto/caneca", `<button>Comprar agora</button>`);
    const home = page("/", "");
    assert.equal(checkOf(auditShop({ pages: [home], products: [bare], speed: null }), "product")?.detail, "productMissing");
    assert.deepEqual(checkOf(auditShop({ pages: [home], products: [bare, page("/produto/bolsa", ld(product()))], speed: null }), "product")?.values, { found: 1, total: 2 });
  });

  it("returns nothing for a site that sells nothing", () => {
    assert.equal(auditShop({ pages: [page("/", FOOTER), page("/contato", "")], products: [], speed: FAST }), null);
  });

  it("reads return and shipping rules from the schema too", () => {
    const rules = product({ offers: offer({ shippingDetails: {}, hasMerchantReturnPolicy: {} }) });
    assert.equal(stateOf(auditShop({ pages: [page("/", "")], products: [page("/products/bag", ld(rules))], speed: null })).policies, "ok");
  });
});

describe("online store: finding the products", () => {
  const home = (body: string) => page("/", body);

  it("takes product links and skips categories, repeats and other sites", () => {
    const pages = [home(`<a href="/collections/bags">Bags</a><a href="/collections/bags/products/bag?variant=1">Bag</a><a href="/products/bag">Bag</a><a href="/tenis/p">Shoe</a><a href="https://other.example/products/x">x</a>`)];
    assert.deepEqual(productLinks(pages), [`${SHOP}/collections/bags/products/bag`, `${SHOP}/tenis/p`]);
    assert.deepEqual(listingLinks(pages), [`${SHOP}/collections/bags`]);
  });

  it("tries long names at the root only when the site has a cart", () => {
    const names = `<a href="/bolsa-de-linho-azul">Bolsa</a><a href="/sobre">Sobre</a>`;
    assert.deepEqual(productLinks([home(names)]), []);
    assert.deepEqual(productLinks([home(`${names}<a href="/carrinho">Carrinho</a>`)]), [`${SHOP}/bolsa-de-linho-azul`]);
  });

  it("goes through a category when the home page has no product, and stops at three products", async () => {
    const asked: string[] = [];
    const site: Record<string, string> = { "/collections/bags": ["a", "b", "c", "d", "e"].map((name) => `<a href="/products/${name}">x</a>`).join("") };
    const read = async (address: string): Promise<SitePage> => {
      const path = new URL(address).pathname;
      asked.push(path);
      return { ...page(path, site[path] ?? ld(product({ name: path }))), refused: false, asBrowser: false };
    };
    const start = { ...home(`<a href="/collections/bags">Bags</a>`), refused: false, asBrowser: false };
    const found = await readProducts([start], read);
    assert.deepEqual(found.map((sold) => new URL(sold.url).pathname), ["/products/a", "/products/b", "/products/c"]);
    assert.ok(asked.length <= 5);
    asked.length = 0;
    assert.deepEqual(await readProducts([{ ...start, html: html(`<a href="/contact">Contact</a>`) }], read), []);
    assert.deepEqual(asked, []);
  });

  it("counts a page once", () => {
    const bag = page("/products/bag", ld(product()));
    assert.equal(soldPages([bag, bag]).length, 1);
  });
});

describe("online store: which side of the audit opens", () => {
  const shop = auditShop({ pages: [page("/", "")], products: [page("/products/bag", ld(product()))], speed: null });
  const result: AuditResult = { site: `${SHOP}/`, score: 40, checks: [], pages: [], speed: null, indexed: null, toFix: 0, shop };
  const latest: LatestAudit = { at: new Date(0), result, previousScore: null, history: [{ at: new Date(0), score: 40 }], shopHistory: [{ at: new Date(0), score: shop!.score }] };

  it("opens on the store when the business has no address", () => {
    assert.equal(auditSide(latest, undefined, null).view, "shop");
    assert.equal(auditSide(latest, undefined, "Rua Augusta, 100").view, "local");
    assert.equal(auditSide(latest, "local", null).view, "local");
    assert.equal(auditSide(null, "shop", null).view, "local");
    assert.equal(auditSide({ ...latest, result: { ...result, shop: null } }, undefined, null).view, "local");
  });

  it("keeps each score with its own checks and history", () => {
    assert.equal(auditSide(latest, "local", null).reading?.score, 40);
    assert.deepEqual(auditSide(latest, "shop", null).reading?.history.map((point) => point.score), [shop!.score]);
    assert.equal(auditSide({ ...latest, result: { ...result, shop: null } }, "shop", null).reading, null);
  });

  it("reads the stored result back, and an older one without a store", () => {
    const stored = resultOf(JSON.parse(JSON.stringify(result)));
    assert.deepEqual(stored?.shop, shop);
    assert.equal(resultOf({ ...result, shop: null })?.shop, null);
    assert.equal(resultOf({ site: result.site, score: 40, checks: [], pages: [] })?.shop, undefined);
  });
});

describe("online store: every result has its words", () => {
  const DETAILS = ["productOk", "productIncomplete", "productSome", "productMissing", "policiesOk", "policiesMissing", "copyOk", "copyMissing", "breadcrumbOk", "breadcrumbMissing"];

  it("in every language", async () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const { default: messages } = await import(`../../../messages/${locale}.json`, { with: { type: "json" } });
      const { seen, detail, fix, short } = messages.app.siteAudit as Record<"seen" | "detail" | "fix" | "short", Record<string, string>>;
      for (const id of SHOP_CHECKS) assert.ok(short[id], `${locale} short.${id}`);
      for (const key of DETAILS) {
        assert.ok(seen[key] && detail[key], `${locale} ${key}`);
        if (!key.endsWith("Ok")) assert.ok(fix[key], `${locale} fix.${key}`);
      }
    }
  });
});
