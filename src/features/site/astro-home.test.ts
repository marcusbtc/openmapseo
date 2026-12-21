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

import { HOME_FAQ } from "./home-content";
import { localizedPath } from "./locale-route";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const REPO = "https://example.com/openmapseo";
const HOMES: { path: string; locale: Locale; lang: string }[] = [
  { path: "/", locale: "en", lang: "en" },
  { path: "/pt", locale: "pt-BR", lang: "pt" },
  { path: "/es", locale: "es", lang: "es" },
];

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

async function page(path: string, repo: string | null): Promise<string> {
  if (repo) process.env.PUBLIC_REPO_URL = repo;
  else delete process.env.PUBLIC_REPO_URL;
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

function section(html: string, name: string): string {
  const match = html.match(new RegExp(`<section class="${name}[ "][\\s\\S]*?</section>`));
  assert.ok(match, name);
  return match[0];
}

describe("the Astro home page as served", { timeout: 120_000 }, () => {
  before(async () => {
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

  it("renders the headline, the pricing band and every FAQ answer in each language", async () => {
    for (const home of HOMES) {
      const html = await page(home.path, null);
      const t = translator(home.locale, "site.home");
      assert.match(html, new RegExp(`<html lang="${home.lang}"`));
      const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      assert.ok(heading, home.path);
      assert.equal(visibleText(heading[1]), `${t("titleLead")} ${t("titleAccent")}`);
      const pricing = section(html, "home-pricing");
      assert.ok(pricing.includes(`href="${localizedPath("/pricing", home.locale)}"`), home.path);
      const faq = section(html, "home-faq");
      const questions = [...faq.matchAll(/<summary>([\s\S]*?)<\/summary>/g)].map((match) => visibleText(match[1]).replace(/ \+$/, ""));
      assert.deepEqual(questions, HOME_FAQ.map((item) => t(`faq${item}q`)));
    }
  });

  it("keeps credit amounts and prices off the home page", async () => {
    for (const home of HOMES) {
      const text = visibleText(await page(home.path, REPO));
      assert.doesNotMatch(text, /(US\$|R\$|\$|€|£)\s?\d/, home.path);
      assert.doesNotMatch(text, /\d[\d.,]*\s*(credits?|créditos?)\b/i, home.path);
    }
  });

  it("shows the code, the copy button and a linked announcement only when PUBLIC_REPO_URL is set", async () => {
    for (const home of HOMES) {
      const t = translator(home.locale, "site.home");
      const announce = translator(home.locale, "site.announce");

      const closed = await page(home.path, null);
      assert.doesNotMatch(closed, /class="home-open-source[ "]/);
      assert.doesNotMatch(closed, /class="copy-button"/);
      assert.doesNotMatch(closed, /class="hero-badge"/);
      assert.ok(visibleText(closed).includes(announce("soon")), home.path);
      assert.ok(closed.includes(`<aside aria-label="${announce("label")}">`), home.path);
      assert.ok(visibleText(section(closed, "home-faq")).includes(t("faq6aSoon")), home.path);

      const open = await page(home.path, REPO);
      const code = section(open, "home-open-source");
      assert.ok(code.includes(`href="${REPO}"`), home.path);
      assert.match(code, /class="copy-button" data-copy="git clone https:\/\/example\.com\/openmapseo/);
      assert.match(open, new RegExp(`<a class="announce" href="${REPO.replace(/[.]/g, "\\.")}"`));
      assert.ok(visibleText(section(open, "home-faq")).includes(t("faq6a")), home.path);
      assert.ok(!visibleText(open).includes(announce("soon")), home.path);
    }
  });
});
