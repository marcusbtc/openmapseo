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

import { AGENTS, AGENTS_BEHIND_MORE, AGENTS_IN_HERO, agentSetup, installFileAddress, mcpAddress } from "./agents";
import { HOME_FAQ } from "./home-content";
import { PROJECT_REPO_URL } from "./legal";
import { localizedPath } from "./locale-route";
import { publicOrigin } from "./public";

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

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

  it("shows the calls each client had before and after, with where the numbers come from", async () => {
    const grouped = { en: "1,024", "pt-BR": "1.024", es: "1.024" };
    for (const home of HOMES) {
      const text = visibleText(section(await page(home.path, null), "home-results"));
      const t = translator(home.locale, "site.home.results");
      for (const [after, before, months] of [
        ["984", "37", 5],
        [grouped[home.locale], "100", 4],
        ["380", "30", 3],
      ]) {
        assert.ok(text.includes(`${after} ${t("unit")} ${t("before", { count: before, months })}`), `${home.path} ${after}`);
      }
      assert.ok(text.includes(t("lede")), home.path);
      assert.ok(text.endsWith(t("note")), home.path);
    }
  });

  it("lists the agents under the headline and points each icon at its setup", async () => {
    for (const home of HOMES) {
      const html = await page(home.path, null);
      const strip = html.match(/<div class="agent-strip">[\s\S]*?<\/div>/)?.[0] ?? "";
      const links = [...strip.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]);
      assert.deepEqual(links, [...AGENTS_IN_HERO, AGENTS_BEHIND_MORE[0]].map((agent) => `agent-${agent.id}`), home.path);
      assert.ok(visibleText(strip).includes(`+${AGENTS_BEHIND_MORE.length}`), home.path);
      for (const id of links) assert.ok(html.includes(`role="tabpanel" id="${id}"`), `${home.path} ${id}`);
    }
  });

  it("shows the setup of every agent with the address of this server", async () => {
    const url = mcpAddress(publicOrigin());
    for (const home of HOMES) {
      const agents = decoded(section(await page(home.path, null), "home-agents"));
      assert.equal(agents.match(/role="tabpanel"/g)?.length, AGENTS.length, home.path);
      for (const agent of AGENTS) {
        assert.ok(agents.includes(`data-copy="${agentSetup(agent.id, url).code}"`), `${home.path} ${agent.id}`);
      }
    }
  });

  it("copies a prompt that points to the install file from every agent button", async () => {
    const base = publicOrigin();
    for (const home of HOMES) {
      const t = translator(home.locale, "site.home.agents");
      const prompt = t("prompt", { file: installFileAddress(base), url: mcpAddress(base) });
      const buttons = [...decoded(await page(home.path, null)).matchAll(/<button[^>]*class="agent-strip-copy"[^>]*data-copy="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)];
      assert.equal(buttons.length, 3, home.path);
      for (const [, copied, label] of buttons) assert.deepEqual([copied, visibleText(label)], [prompt, t("copyPrompt")], home.path);
    }
  });

  it("draws the hero grid as 49 pins to pick from, one of them picked", async () => {
    for (const home of HOMES) {
      const hero = section(await page(home.path, null), "home-hero");
      const radios = hero.match(/<input type="radio"[^>]*>/g) ?? [];
      assert.equal(radios.length, 49, home.path);
      assert.equal(radios.filter((radio) => /\schecked/.test(radio)).length, 1, home.path);
    }
  });

  it("opens only the first question", async () => {
    for (const home of HOMES) {
      const faq = section(await page(home.path, null), "home-faq");
      const open = [...faq.matchAll(/<details([^>]*)>/g)].map((match) => /\sopen/.test(match[1]));
      assert.deepEqual(open, HOME_FAQ.map((_, index) => index === 0), home.path);
    }
  });

  it("keeps credit amounts and prices off the home page", async () => {
    for (const home of HOMES) {
      const text = visibleText(await page(home.path, REPO));
      assert.doesNotMatch(text, /(US\$|R\$|\$|€|£)\s?\d/, home.path);
      assert.doesNotMatch(text, /\d[\d.,]*\s*(credits?|créditos?)\b/i, home.path);
    }
  });

  it("links the header, the announcement, the open source block and the footer to the project repository", async () => {
    for (const home of HOMES) {
      for (const [override, repo] of [[null, PROJECT_REPO_URL], [REPO, REPO]] as const) {
        const html = await page(home.path, override);
        const t = translator(home.locale, "site.home");
        const site = translator(home.locale, "site");
        const href = `href="${repo}"`;
        assert.match(html, new RegExp(`<a class="github-link github-link-bar" ${escaped(href)} aria-label="${site("chrome.github")}">`), home.path);
        assert.match(html, new RegExp(`<a class="announce" ${escaped(href)}>`), home.path);
        const code = section(html, "home-open-source");
        assert.match(code, new RegExp(`<a class="btn-solid btn-github" ${escaped(href)}>[\\s\\S]*?${t("starOnGithub")}</a>`), home.path);
        assert.ok(code.includes(`href="${localizedPath("/docs/self-host", home.locale)}"`), home.path);
        assert.ok(code.includes(`data-copy="git clone ${repo} openmapseo`), home.path);
        assert.ok(html.includes(`<a ${href}>${site("links.github")}</a>`), home.path);
        assert.ok(visibleText(section(html, "home-faq")).includes(t("faq6a")), home.path);
        if (override) assert.ok(!html.includes(PROJECT_REPO_URL), home.path);
      }
    }
  });
});
