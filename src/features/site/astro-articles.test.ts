import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import type { Locale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { goalAnswer, goalTemplates } from "@/features/review-goal/goal-text";

import { docText, legalText, postJsonLd, postText, postUpdated, type LegalPage } from "./articles";
import { pageHead } from "./head";
import { localizedPath } from "./locale-route";
import { localizedCanonical, publicRoutes } from "./public";
import { postReading, readingLink } from "./reading";
import { searchText } from "./search-text";
import { breadcrumbJsonLd, reviewCalculatorJsonLd } from "./structured-data";
import { DOCS, POSTS } from "./slugs";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const REPO = "https://example.com/openmapseo";
const LOCALES: { locale: Locale; lang: string }[] = [
  { locale: "en", lang: "en" },
  { locale: "pt-BR", lang: "pt" },
  { locale: "es", lang: "es" },
];
const ADDRESS_TAGS = new Set(["canonical", "alternate", "og:url", "og:image", "og:locale"]);
const LEGAL: LegalPage[] = ["privacy", "terms"];

const run = promisify(execFile);
let output = "";
let server: Server | null = null;
let origin = "";

async function buildSite(): Promise<Handler> {
  const cache = join(ROOT, "node_modules", ".cache");
  await mkdir(cache, { recursive: true });
  output = await mkdtemp(join(cache, "site-test-"));
  const astro = join(ROOT, "node_modules", "astro", "bin", "astro.mjs");
  await run(process.execPath, [astro, "build", "--root", join(ROOT, "site"), "--outDir", output], {
    cwd: ROOT,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  process.env.ASTRO_NODE_LOGGING = "disabled";
  const entry: { handler: Handler } = await import(pathToFileURL(join(output, "server", "entry.mjs")).href);
  return entry.handler;
}

async function page(route: string, locale: Locale): Promise<string> {
  const path = localizedPath(route, locale);
  const response = await fetch(`${origin}${path}`);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
  return response.text();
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

function canonical(html: string): string | undefined {
  return html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
}

function articleBody(html: string): string {
  const start = html.indexOf('<div class="prose-body">');
  assert.notEqual(start, -1);
  return html.slice(start);
}

function jsonLd(html: string): { "@type": string }[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
}

function fences(markdown: string): number {
  return (markdown.match(/^```/gm) ?? []).length / 2;
}

describe("the Astro docs, blog and legal pages as served", { timeout: 180_000 }, () => {
  before(async () => {
    process.env.PUBLIC_REPO_URL = REPO;
    const handler = await buildSite();
    const listening = createServer(handler);
    server = listening;
    await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  });

  after(async () => {
    delete process.env.PUBLIC_REPO_URL;
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    if (output) await rm(output, { recursive: true, force: true });
  });

  it("lists every doc on the docs hub in each language", async () => {
    for (const { locale, lang } of LOCALES) {
      const site = translator(locale, "site");
      const html = await page("/docs", locale);
      assert.match(html, new RegExp(`<html lang="${lang}"`));
      assert.equal(heading(html), site("docsHub.title", { count: DOCS.length }));
      assert.equal(canonical(html), localizedCanonical("/docs", locale));
      for (const slug of DOCS) assert.ok(html.includes(`class="docs-tile" href="${localizedPath(`/docs/${slug}`, locale)}"`), `${locale} ${slug}`);
    }
  });

  it("renders each doc with linked headings, one highlighted block per fence and a link to the next doc", async () => {
    for (const { locale } of LOCALES) {
      for (const [position, slug] of DOCS.entries()) {
        const doc = docText(slug, locale);
        const html = await page(`/docs/${slug}`, locale);
        assert.equal(heading(html), doc.title, `${locale} ${slug}`);
        assert.equal(canonical(html), localizedCanonical(`/docs/${slug}`, locale));
        assert.ok(html.includes(`href="${localizedPath(`/docs/${slug}`, locale)}" aria-current="page"`), `${locale} ${slug}`);
        for (const [, id] of html.matchAll(/<h[23] id="([^"]+)" class="prose-heading">/g)) assert.ok(html.includes(`href="#${id}"`), `${locale} ${slug} ${id}`);
        assert.equal((html.match(/class="code-block"/g) ?? []).length, fences(doc.body), `${locale} ${slug}`);
        const next = DOCS[position + 1];
        if (next) assert.ok(html.includes(`href="${localizedPath(`/docs/${next}`, locale)}" rel="next"`), `${locale} ${slug}`);
      }
    }
  });

  it("links the repository and its clone command from the self-host doc", async () => {
    for (const { locale } of LOCALES) {
      const body = articleBody(await page("/docs/self-host", locale));
      assert.ok(body.includes(`href="${REPO}"`), locale);
      assert.ok(visibleText(body).includes(`git clone ${REPO}`), locale);
    }
  });

  it("lists every post on the blog in each language", async () => {
    for (const { locale } of LOCALES) {
      const html = await page("/blog", locale);
      assert.equal(heading(html), translator(locale, "blog")("title", { count: POSTS.length }));
      assert.equal(canonical(html), localizedCanonical("/blog", locale));
      for (const slug of POSTS) assert.ok(html.includes(`href="${localizedPath(`/blog/${slug}`, locale)}"`), `${locale} ${slug}`);
    }
  });

  it("marks each post as an article with the same structured data as the app", async () => {
    for (const { locale } of LOCALES) {
      for (const slug of POSTS) {
        const html = await page(`/blog/${slug}`, locale);
        assert.equal(heading(html), postText(slug, locale).title, `${locale} ${slug}`);
        assert.equal(canonical(html), localizedCanonical(`/blog/${slug}`, locale));
        assert.ok(html.includes('<meta property="og:type" content="article">'), `${locale} ${slug}`);
        assert.deepEqual(jsonLd(html).filter((item) => item["@type"] === "BlogPosting"), [postJsonLd(slug, locale)], `${locale} ${slug}`);
        assert.ok(visibleText(html).includes(postUpdated(slug, locale)), `${locale} ${slug}`);
      }
    }
  });

  it("ends each post with links to the feature and guides that continue it", async () => {
    for (const { locale } of LOCALES) {
      for (const slug of POSTS) {
        const html = await page(`/blog/${slug}`, locale);
        const nav = html.match(/<nav class="reading"[\s\S]*?<\/nav>/)?.[0] ?? "";
        const expected = postReading(slug).map((route) => readingLink(route, locale)!);
        assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), expected.map((link) => link.href), `${locale} ${slug}`);
        for (const link of expected) assert.ok(visibleText(nav).includes(link.title), `${locale} ${slug} ${link.title}`);
      }
    }
  });

  it("gives every page its search title, description, canonical, languages, social image and one breadcrumb trail", async () => {
    for (const { locale } of LOCALES) {
      for (const route of publicRoutes().filter((path) => searchText(path, locale))) {
        const html = await page(route, locale);
        const text = searchText(route, locale)!;
        assert.equal(decoded(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""), `${text.title} · Open Map SEO`, `${locale} ${route}`);
        assert.equal(decoded(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ""), text.description, `${locale} ${route}`);
        assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${locale} ${route}`);
        const served = decoded(html);
        for (const { attributes } of pageHead(route, locale, text).tags.filter((tag) => ADDRESS_TAGS.has(tag.attributes.rel ?? tag.attributes.property))) {
          const written = Object.entries(attributes).map(([name, value]) => `${name}="${value}"`).join(" ");
          assert.ok(served.includes(written), `${locale} ${route} ${written}`);
        }
        const expected = breadcrumbJsonLd(route, locale);
        assert.deepEqual(jsonLd(html).filter((item) => item["@type"] === "BreadcrumbList"), expected ? [expected] : [], `${locale} ${route}`);
      }
    }
  });

  it("answers the review calculator in the page itself, before any script runs", async () => {
    for (const { locale } of LOCALES) {
      const html = await page("/tools/review-goal", locale);
      const answer = goalAnswer({ rating: "4.3", count: "128", target: "4.8" }, goalTemplates(translator(locale, "reviewGoal")), locale);
      assert.equal(heading(html), translator(locale, "site.tools.reviewGoal")("title"));
      assert.equal(answer.number, "320");
      assert.ok(visibleText(html).includes(`${answer.number} ${answer.text}`), locale);
      assert.deepEqual(jsonLd(html).filter((item) => item["@type"] === "WebApplication"), [reviewCalculatorJsonLd(locale)]);
      const rows = [...html.matchAll(/<tr[^>]*>\s*<th scope="row">([^<]+)<\/th>\s*<td>([^<]+)<\/td>/g)].map((match) => match[2]);
      assert.deepEqual(rows, ["3", "7", "19"]);
    }
  });

  it("renders the privacy and terms text with its update date", async () => {
    for (const { locale } of LOCALES) {
      for (const legal of LEGAL) {
        const text = legalText(legal, locale);
        const html = await page(`/${legal}`, locale);
        assert.equal(heading(html), text.title, `${locale} ${legal}`);
        assert.equal(canonical(html), localizedCanonical(`/${legal}`, locale));
        assert.ok(visibleText(html).includes(text.updated), `${locale} ${legal}`);
      }
    }
  });

  it("answers not found for a doc or post that does not exist", async () => {
    for (const path of ["/docs/unknown", "/pt/blog/unknown", "/tools/unknown"]) assert.equal((await fetch(`${origin}${path}`)).status, 404, path);
  });
});
