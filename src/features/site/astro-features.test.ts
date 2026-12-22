import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { regularNote, withRegular } from "@/features/billing/discount-texts";
import { isBillingOn } from "@/features/billing/mode";
import { MONTHLY_PLANS, PAY_AS_YOU_GO } from "@/features/billing/offer";
import { PRICE_TABLE, rowPrice } from "@/features/billing/price-table";
import { signupHref } from "@/features/paywall/chosen-pack";
import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { installFileAddress, mcpAddress } from "./agents";
import { featureQuestions } from "./feature-questions";
import { pageHead } from "./head";
import { localizedPath } from "./locale-route";
import { publicOrigin } from "./public";
import { featureReading, readingLink } from "./reading";
import { SLUGS, featureFacts, related } from "./resources";
import { searchText } from "./search-text";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const LOCALES: Locale[] = ["en", "pt-BR", "es"];
const NO_DISCOUNT = { CREDIT_DISCOUNT_PERCENT: "", CREDIT_DISCOUNT_UNTIL: "" };
const DISCOUNT = { CREDIT_DISCOUNT_PERCENT: "50", CREDIT_DISCOUNT_UNTIL: "2099-12-31" };

const run = promisify(execFile);
let output = "";
let server: Server | null = null;
let origin = "";

async function buildSite(): Promise<Handler> {
  const cache = join(ROOT, "node_modules", ".cache");
  await mkdir(cache, { recursive: true });
  output = await mkdtemp(join(cache, "site-features-test-"));
  const astro = join(ROOT, "node_modules", "astro", "bin", "astro.mjs");
  await run(process.execPath, [astro, "build", "--root", join(ROOT, "site"), "--outDir", output], { cwd: ROOT, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" } });
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  process.env.ASTRO_NODE_LOGGING = "disabled";
  const entry: { handler: Handler } = await import(pathToFileURL(join(output, "server", "entry.mjs")).href);
  return entry.handler;
}

async function served(path: string): Promise<{ status: number; html: string }> {
  const response = await fetch(`${origin}${path}`);
  return { status: response.status, html: await response.text() };
}

async function page(path: string): Promise<string> {
  const { status, html } = await served(path);
  assert.equal(status, 200, path);
  return html;
}

function withEnv<T>(values: Record<string, string>, body: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  Object.assign(process.env, values);
  return body().finally(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

function decoded(html: string): string {
  return html
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function visibleText(html: string): string {
  const body = html.replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  return decoded(body).replace(/\s+/g, " ").trim();
}

function heading(html: string): string {
  const match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  assert.ok(match);
  return visibleText(match[1]);
}

function section(html: string, id: string): string {
  const match = html.match(new RegExp(`<section [^>]*aria-labelledby="${id}"[^>]*>[\\s\\S]*?</section>`));
  assert.ok(match, id);
  return match[0];
}

function title(html: string): string {
  const match = html.match(/<title>([\s\S]*?)<\/title>/);
  assert.ok(match);
  return decoded(match[1]);
}

function canonical(html: string): string | undefined {
  return html.match(/<link[^>]*rel="canonical"[^>]*>/)?.[0].match(/href="([^"]+)"/)?.[1];
}

describe("the Astro feature pages and pricing as served", { timeout: 120_000 }, () => {
  before(async () => {
    const handler = await buildSite();
    const listening = createServer(handler);
    server = listening;
    await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    if (output) await rm(output, { recursive: true, force: true });
  });

  it("names each feature in its headline, links its related features and answers the questions in each language", async () => {
    for (const locale of LOCALES) {
      const page_ = translator(locale, "site.featurePage");
      const home = translator(locale, "site.home");
      const common = [page_("faqCostQ"), ...(isBillingOn() ? [page_("faqTryQ")] : []), page_("faqExpireQ"), page_("faqApproveQ")];
      for (const slug of SLUGS) {
        const path = localizedPath(`/features/${slug}`, locale);
        const html = await page(path);
        const item = translator(locale, `site.items.${slug}`);
        const lede = item("lede", { count: MONTHLY_PLANS.length, ...featureFacts(slug) });
        const head = pageHead(`/features/${slug}`, locale, searchText(`/features/${slug}`, locale)!);
        const questions = featureQuestions(slug, locale);
        assert.equal(heading(html), `${item("name")}. ${item("title")}`, path);
        assert.equal(title(html), head.title, path);
        assert.equal(canonical(html), head.tags.find((tag) => tag.attributes.rel === "canonical")?.attributes.href, path);
        assert.ok(visibleText(html).includes(lede), path);
        const linked = [...section(html, "feature-related-title").matchAll(/<a class="ring tile-link" href="([^"]+)"/g)].map((match) => match[1]);
        assert.deepEqual(linked, related(slug).map((other) => localizedPath(`/features/${other}`, locale)), path);
        const faq = section(html, "feature-faq-title");
        const asked = [...faq.matchAll(/<summary>([\s\S]*?)<\/summary>/g)].map((match) => visibleText(match[1]).replace(/ \+$/, ""));
        assert.deepEqual(asked, [...questions.map((item_) => item_.q), ...common], path);
        for (const { a } of questions) assert.ok(visibleText(faq).includes(a), `${path}: ${a}`);
        for (const route of featureReading(slug)) assert.ok(html.includes(`<a href="${readingLink(route, locale)!.href}"> <span`) || html.includes(`<a href="${readingLink(route, locale)!.href}"><span`), `${path} ${route}`);
        assert.ok(visibleText(faq).includes(page_("faqCostA")), path);
        assert.ok(visibleText(faq).includes(home("faq3a")), path);
        assert.ok(faq.includes(`href="${localizedPath("/pricing", locale)}"`), path);
      }
    }
  });

  it("keeps credit amounts and prices on the pricing page, off every feature page and the hub", async () => {
    for (const locale of LOCALES) {
      for (const path of ["/features", ...SLUGS.map((slug) => `/features/${slug}`)].map((route) => localizedPath(route, locale))) {
        const text = visibleText(await page(path));
        assert.doesNotMatch(text, /(US\$|R\$|\$|€|£)\s?\d/, path);
        assert.doesNotMatch(text, /\d[\d.,]*\s*(credits?|créditos?)\b/i, path);
      }
    }
  });

  it("copies the agent instructions from the MCP page only", async () => {
    const base = publicOrigin();
    for (const locale of LOCALES) {
      const t = translator(locale, "site.home.agents");
      const prompt = t("prompt", { file: installFileAddress(base), url: mcpAddress(base) });
      for (const slug of SLUGS) {
        const html = decoded(await page(localizedPath(`/features/${slug}`, locale)));
        const buttons = [...html.matchAll(/<button[^>]*data-copy="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map((match) => [match[1], visibleText(match[2])]);
        assert.deepEqual(buttons, slug === "mcp" ? [[prompt, t("copyPrompt")]] : [], `${locale} ${slug}`);
      }
    }
  });

  it("lists every feature on the hub", async () => {
    for (const locale of LOCALES) {
      const html = await page(localizedPath("/features", locale));
      assert.equal(heading(html), translator(locale, "site.hub")("title", { count: SLUGS.length }));
      for (const slug of SLUGS) assert.ok(html.includes(`<a class="ring tile-link" href="${localizedPath(`/features/${slug}`, locale)}"`), slug);
    }
  });

  it("answers an unknown feature with not found", async () => {
    assert.equal((await served("/features/nope")).status, 404);
    assert.equal((await served("/pt/features/whatsapp")).status, 404);
  });

  it("prices every run on the pricing page from the billing config at request time", async () => {
    for (const env of [NO_DISCOUNT, DISCOUNT]) {
      await withEnv(env, async () => {
        for (const locale of LOCALES) {
          const html = await page(localizedPath("/pricing", locale));
          const pricing = translator(locale, "site.pricing");
          const costs = translator(locale, "site.costs");
          const discount = translator(locale, "discount");
          const table = section(html, "custos-titulo");
          const rows = [...table.matchAll(/<tr>\s*<th scope="row">([\s\S]*?)<\/th>\s*<td class="m">([\s\S]*?)<\/td>\s*<\/tr>/g)].map((match) => [decoded(match[1]), decoded(match[2])]);
          const expected = PRICE_TABLE.map((row) => {
            const price = rowPrice(row);
            return [costs(row.id), withRegular(discount, pricing("credits", { n: price.list }), price.list, price.regular)];
          });
          assert.deepEqual(rows, expected, locale);
          const regular = PRICE_TABLE.map((row) => rowPrice(row)).find((price) => price.list < price.regular);
          if (env === DISCOUNT) {
            assert.ok(regular, "the discount lowers at least one run");
            assert.ok(rows.some(([, credits]) => credits.includes(regularNote(discount, regular.regular))), locale);
          } else {
            assert.equal(regular, undefined);
          }
          for (const pack of [...MONTHLY_PLANS.map((plan) => plan.id), PAY_AS_YOU_GO.id]) assert.ok(html.includes(`href="${localizedPath(signupHref(pack), locale)}"`), pack);
          assert.ok(html.includes(`href="${localizedPath("/terms", locale)}"`), locale);
        }
      });
    }
  });
});
