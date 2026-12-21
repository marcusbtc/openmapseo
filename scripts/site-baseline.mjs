#!/usr/bin/env node
import { spawn, execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";

const USAGE = `Usage: node scripts/site-baseline.mjs <base-url> [--out <dir>] [--expect <urls.json>] [--lighthouse <runs>] [--no-screenshots]

Captures the public site at <base-url>: every public URL in every locale with its SEO tags,
full-page screenshots at three widths, and optionally Lighthouse medians.

  --out <dir>          where urls.json, screenshots/ and lighthouse.json go (default: $TMPDIR/site-baseline)
  --expect <urls.json> also visit every page path listed in an earlier urls.json
  --lighthouse <runs>  run Lighthouse 12 (mobile, performance + accessibility) this many times per page
  --no-screenshots     skip the screenshots
  CHROME_PATH          Chrome binary (default: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome)`;

const LOCALE_PREFIXES = { "/pt": "pt-BR", "/es": "es" };
const PUBLIC_ROOTS = ["features", "pricing", "docs", "blog", "demo", "privacy", "terms", "tools", "google-business-profile"];
const LEGACY_PATHS = ["/google-business-profile", "/pt/google-business-profile", "/es/google-business-profile"];
const SCREENSHOT_PATHS = ["/", "/features/grid", "/pricing", "/docs", "/blog"];
const LIGHTHOUSE_PATHS = ["/", "/features/grid", "/pricing", "/docs/getting-started"];
const VIEWPORTS = [
  { width: 1440, height: 900, mobile: false },
  { width: 1024, height: 900, mobile: false },
  { width: 390, height: 844, mobile: true },
];
const USER_AGENT = "site-baseline/1";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FETCH_CONCURRENCY = 4;
const MAX_REDIRECTS = 10;

function parseArgs(argv) {
  const options = { base: null, out: join(tmpdir(), "site-baseline"), expect: null, lighthouse: 0, screenshots: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") options.out = argv[++i];
    else if (arg === "--expect") options.expect = argv[++i];
    else if (arg === "--lighthouse") options.lighthouse = Number(argv[++i]);
    else if (arg === "--no-screenshots") options.screenshots = false;
    else if (arg === "--help" || arg === "-h") return null;
    else if (!options.base) options.base = arg;
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!options.base || !Number.isInteger(options.lighthouse) || options.lighthouse < 0) return null;
  options.base = new URL(options.base).origin;
  return options;
}

function splitLocale(path) {
  for (const [prefix, locale] of Object.entries(LOCALE_PREFIXES)) {
    if (path === prefix) return { locale, route: "/" };
    if (path.startsWith(`${prefix}/`)) return { locale, route: path.slice(prefix.length) };
  }
  return { locale: "en", route: path };
}

function isPublic(path) {
  const { route } = splitLocale(path);
  return route === "/" || PUBLIC_ROOTS.includes(route.split("/")[1]);
}

function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

function decodeEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
    const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return String.fromCodePoint(point);
  });
}

function textOf(fragment) {
  return decodeEntities(fragment.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function attributesOf(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function readTags(html) {
  const headEnd = html.indexOf("</head>");
  const head = headEnd === -1 ? html : html.slice(0, headEnd);
  const tags = [...html.matchAll(/<(meta|link)\b[^>]*>/gi)].map((match) => ({ element: match[1].toLowerCase(), attributes: attributesOf(match[0]) }));
  const meta = (key, value) => tags.find((tag) => tag.element === "meta" && tag.attributes[key]?.toLowerCase() === value)?.attributes.content ?? null;
  const links = (rel) => tags.filter((tag) => tag.element === "link" && tag.attributes.rel?.toLowerCase().split(/\s+/).includes(rel)).map((tag) => tag.attributes);
  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const hreflang = {};
  for (const link of links("alternate")) if (link.hreflang) hreflang[link.hreflang] = link.href;
  return {
    title: title ? textOf(title[1]) : null,
    description: meta("name", "description"),
    canonical: links("canonical")[0]?.href ?? null,
    hreflang,
    ogTitle: meta("property", "og:title"),
    ogImage: meta("property", "og:image"),
    robots: meta("name", "robots"),
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => textOf(match[1])),
  };
}

function linksOf(html, pageUrl, internalOrigins) {
  const paths = new Set();
  for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attributesOf(match[0]).href;
    if (!href || /^(mailto|tel|javascript):/i.test(href)) continue;
    const url = new URL(href, pageUrl);
    if (internalOrigins.has(url.origin)) paths.add(normalizePath(url.pathname));
  }
  return paths;
}

function flightRows(html) {
  let flight = "";
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(match[1]);
  const bytes = Buffer.from(flight, "utf8");
  const rows = new Map();
  let position = 0;
  while (position < bytes.length) {
    const colon = bytes.indexOf(0x3a, position);
    if (colon === -1) break;
    const id = bytes.subarray(position, colon).toString();
    if (bytes[colon + 1] === 0x54) {
      const comma = bytes.indexOf(0x2c, colon);
      const length = parseInt(bytes.subarray(colon + 2, comma).toString(), 16);
      rows.set(id, { text: true, body: bytes.subarray(comma + 1, comma + 1 + length).toString(), head: bytes.subarray(position, comma + 1).toString() });
      position = comma + 1 + length;
    } else {
      const end = bytes.indexOf(0x0a, colon) === -1 ? bytes.length : bytes.indexOf(0x0a, colon);
      rows.set(id, { text: false, body: bytes.subarray(colon + 1, end).toString() });
      position = end + 1;
    }
  }
  return rows;
}

function parseRow(body) {
  for (const candidate of [body, body.replace(/^[A-Z]+/, "")]) {
    try {
      return JSON.parse(candidate);
    } catch {}
  }
  return undefined;
}

function findMessages(value, found = []) {
  if (!value || typeof value !== "object") return found;
  if (!Array.isArray(value) && value.messages && typeof value.messages === "object" && !Array.isArray(value.messages)) {
    found.push(value.messages);
    return found;
  }
  for (const child of Object.values(value)) findMessages(child, found);
  return found;
}

function textReferences(value, ids = new Set()) {
  if (typeof value === "string" && /^\$[0-9a-f]+$/.test(value)) ids.add(value.slice(1));
  else if (value && typeof value === "object") for (const child of Object.values(value)) textReferences(child, ids);
  return ids;
}

function documentBytes(text) {
  const escaped = JSON.stringify(text).replace(/[&<>\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return Buffer.byteLength(escaped) - 2;
}

function messagesPayload(html) {
  const rows = flightRows(html);
  const catalogs = [...rows.values()].filter((row) => !row.text).flatMap((row) => findMessages(parseRow(row.body)));
  if (catalogs.length === 0) return null;
  let bytes = 0;
  for (const catalog of catalogs) {
    bytes += documentBytes(JSON.stringify(catalog));
    for (const id of textReferences(catalog)) {
      const row = rows.get(id);
      if (row?.text) bytes += documentBytes(row.head + row.body);
    }
  }
  return { documentBytes: bytes, catalogs: catalogs.length, topLevelKeys: Object.keys(catalogs[0]).length };
}

async function fetchFollowing(base, path) {
  const hops = [];
  let url = new URL(path, base).href;
  for (let i = 0; i <= MAX_REDIRECTS; i += 1) {
    const response = await fetch(url, { redirect: "manual", headers: { "user-agent": USER_AGENT, accept: "text/html" } });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      hops.push({ status: response.status, location });
      await response.arrayBuffer();
      url = new URL(location, url).href;
      continue;
    }
    const body = Buffer.from(await response.arrayBuffer());
    return { status: hops[0]?.status ?? response.status, finalStatus: response.status, finalUrl: url, redirects: hops, body, contentType: response.headers.get("content-type") ?? "" };
  }
  throw new Error(`too many redirects from ${path}`);
}

async function inPool(items, size, work) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

async function readSitemap(base) {
  const response = await fetchFollowing(base, "/sitemap.xml");
  const locations = [...response.body.toString().matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(decodeEntities(match[1].trim())));
  return {
    status: response.finalStatus,
    urls: locations.length,
    origins: [...new Set(locations.map((url) => url.origin))],
    paths: locations.map((url) => normalizePath(url.pathname)),
  };
}

async function readRobots(base) {
  const response = await fetchFollowing(base, "/robots.txt");
  return { status: response.finalStatus, body: response.body.toString() };
}

function appRouteRoots() {
  const appDir = new URL("../src/app/", import.meta.url);
  if (!existsSync(appDir)) return [];
  return readdirSync(appDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("(") && !PUBLIC_ROOTS.includes(entry.name))
    .map((entry) => `/${entry.name}`)
    .sort();
}

async function crawl(base, seeds, internalOrigins) {
  const pages = new Map();
  const sources = new Map();
  const boundaryLinks = new Map();
  const note = (path, source) => {
    if (!sources.has(path)) sources.set(path, new Set());
    sources.get(path).add(source);
  };
  for (const [path, source] of seeds) note(path, source);
  let frontier = [...sources.keys()];
  while (frontier.length > 0) {
    const visited = await inPool(frontier, FETCH_CONCURRENCY, async (path) => [path, await fetchFollowing(base, path)]);
    frontier = [];
    for (const [path, response] of visited) {
      const html = response.contentType.includes("text/html") ? response.body.toString() : "";
      const { locale, route } = splitLocale(path);
      pages.set(path, {
        path,
        locale,
        route,
        status: response.status,
        finalStatus: response.finalStatus,
        finalUrl: response.finalUrl,
        redirects: response.redirects,
        ...readTags(html),
        htmlBytes: response.body.length,
        htmlGzipBytes: gzipSync(response.body).length,
        messages: html ? messagesPayload(html) : null,
      });
      for (const link of linksOf(html, response.finalUrl, internalOrigins)) {
        if (!isPublic(link)) {
          boundaryLinks.set(link, (boundaryLinks.get(link) ?? 0) + 1);
          continue;
        }
        if (!sources.has(link)) frontier.push(link);
        note(link, "link");
      }
    }
  }
  const ordered = [...pages.values()].sort((a, b) => a.route.localeCompare(b.route) || a.locale.localeCompare(b.locale));
  return { pages: ordered.map((page) => ({ ...page, sources: [...sources.get(page.path)].sort() })), boundaryLinks };
}

async function boundaryStatuses(base, boundaryLinks) {
  const entries = [...boundaryLinks.entries()].sort(([a], [b]) => a.localeCompare(b));
  return inPool(entries, FETCH_CONCURRENCY, async ([path, linkCount]) => {
    const response = await fetch(new URL(path, base), { redirect: "manual", headers: { "user-agent": USER_AGENT } });
    await response.arrayBuffer();
    return { path, status: response.status, location: response.headers.get("location"), linkCount };
  });
}

async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), "site-baseline-chrome-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  const endpoint = await new Promise((resolve, reject) => {
    let output = "";
    chrome.stderr.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    chrome.on("exit", (code) => reject(new Error(`chrome exited with ${code}: ${output}`)));
  });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let lastId = 0;
  const pending = new Map();
  const listeners = new Set();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(`${message.error.message}`));
      else resolve(message.result);
    } else {
      for (const listener of listeners) listener(message);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      lastId += 1;
      pending.set(lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const nextEvent = (method, sessionId) =>
    new Promise((resolve) => {
      const listener = (message) => {
        if (message.method !== method || message.sessionId !== sessionId) return;
        listeners.delete(listener);
        resolve(message.params);
      };
      listeners.add(listener);
    });
  const close = async () => {
    socket.close();
    const exited = once(chrome, "exit");
    chrome.kill();
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { send, nextEvent, close };
}

const SETTLE_PAGE = `(async () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await document.fonts.ready;
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
    scrollTo(0, y);
    await pause(150);
  }
  scrollTo(0, 0);
  const images = [...document.images].filter((image) => !image.complete).map((image) => new Promise((resolve) => { image.onload = image.onerror = resolve; }));
  await Promise.race([Promise.all(images), pause(5000)]);
  await pause(800);
  return document.documentElement.scrollHeight;
})()`;

async function screenshot(browser, url, viewport, file) {
  const { browserContextId } = await browser.send("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile });
  await send("Emulation.setTouchEmulationEnabled", { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const loaded = browser.nextEvent("Page.loadEventFired", sessionId);
  await send("Page.navigate", { url });
  await loaded;
  await send("Runtime.evaluate", { expression: SETTLE_PAGE, awaitPromise: true });
  const { cssContentSize } = await send("Page.getLayoutMetrics");
  const height = Math.ceil(cssContentSize.height);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: viewport.width, height, scale: 1 } });
  writeFileSync(file, Buffer.from(data, "base64"));
  await browser.send("Target.closeTarget", { targetId });
  await browser.send("Target.disposeBrowserContext", { browserContextId });
  return { width: viewport.width, height };
}

function slugOf(path) {
  return path === "/" ? "home" : path.slice(1).replaceAll("/", "-");
}

async function takeScreenshots(base, out) {
  const folder = join(out, "screenshots");
  mkdirSync(folder, { recursive: true });
  const browser = await launchChrome();
  const shots = [];
  try {
    for (const path of SCREENSHOT_PATHS) {
      for (const viewport of VIEWPORTS) {
        const name = `${slugOf(path)}-${viewport.width}.png`;
        const size = await screenshot(browser, new URL(path, base).href, viewport, join(folder, name));
        shots.push({ path, file: `screenshots/${name}`, viewport: `${viewport.width}x${viewport.height}`, fullHeight: size.height });
        console.log(`screenshot ${name} ${viewport.width}x${size.height}`);
      }
    }
  } finally {
    await browser.close();
  }
  return shots;
}

function median(values) {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function lighthouseMetrics(report) {
  const requests = report.audits["network-requests"]?.details?.items ?? [];
  const sum = (type, field) => requests.filter((request) => request.resourceType === type).reduce((total, request) => total + (request[field] ?? 0), 0);
  const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;
  return {
    performance: Math.round((report.categories.performance?.score ?? NaN) * 100),
    accessibility: Math.round((report.categories.accessibility?.score ?? NaN) * 100),
    lcpMs: Math.round(report.audits["largest-contentful-paint"].numericValue),
    cls: Math.round(report.audits["cumulative-layout-shift"].numericValue * 1000) / 1000,
    tbtMs: Math.round(report.audits["total-blocking-time"].numericValue),
    scriptTransferKb: kb(sum("Script", "transferSize")),
    scriptResourceKb: kb(sum("Script", "resourceSize")),
    documentTransferKb: kb(sum("Document", "transferSize")),
    documentResourceKb: kb(sum("Document", "resourceSize")),
    benchmarkIndex: report.environment?.benchmarkIndex ?? null,
    runtimeError: report.runtimeError?.code ?? null,
    warnings: report.runWarnings ?? [],
  };
}

async function runLighthouse(base, runs) {
  const run = promisify(execFile);
  const folder = mkdtempSync(join(tmpdir(), "site-baseline-lighthouse-"));
  const samples = Object.fromEntries(LIGHTHOUSE_PATHS.map((path) => [path, []]));
  try {
    for (let round = 1; round <= runs; round += 1) {
      for (const path of LIGHTHOUSE_PATHS) {
        const output = join(folder, `${slugOf(path)}-${round}.json`);
        const args = ["-y", "lighthouse@12", new URL(path, base).href, "--only-categories=performance,accessibility", "--output=json", `--output-path=${output}`, "--chrome-flags=--headless=new", "--quiet"];
        await run("npx", args, { env: { ...process.env, CHROME_PATH: CHROME }, maxBuffer: 64 * 1024 * 1024 });
        const report = JSON.parse(readFileSync(output, "utf8"));
        const metrics = { round, lighthouseVersion: report.lighthouseVersion, ...lighthouseMetrics(report) };
        samples[path].push(metrics);
        rmSync(output);
        console.log(`lighthouse ${path} round ${round}: perf ${metrics.performance} a11y ${metrics.accessibility} lcp ${metrics.lcpMs} tbt ${metrics.tbtMs} cls ${metrics.cls}`);
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const fields = ["performance", "accessibility", "lcpMs", "cls", "tbtMs", "scriptTransferKb", "scriptResourceKb", "documentTransferKb", "documentResourceKb", "benchmarkIndex"];
  const pages = LIGHTHOUSE_PATHS.map((path) => {
    const list = samples[path];
    const summary = {};
    for (const field of fields) {
      const values = list.map((sample) => sample[field]);
      summary[field] = { median: median(values), min: Math.min(...values), max: Math.max(...values) };
    }
    return { path, runs: list.length, median: Object.fromEntries(fields.map((field) => [field, summary[field].median])), range: summary, samples: list };
  });
  return { formFactor: "mobile", throttling: "simulated (Lighthouse default)", categories: ["performance", "accessibility"], runsPerPage: runs, pages };
}

function countBy(pages, key) {
  const counts = {};
  for (const page of pages) counts[page[key]] = (counts[page[key]] ?? 0) + 1;
  return counts;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.log(USAGE);
    process.exit(1);
  }
  mkdirSync(options.out, { recursive: true });
  const sitemap = await readSitemap(options.base);
  const robots = await readRobots(options.base);
  const internalOrigins = new Set([options.base, ...sitemap.origins]);
  const expected = options.expect ? JSON.parse(readFileSync(options.expect, "utf8")).pages.map((page) => page.path) : [];
  const seeds = [
    ...sitemap.paths.filter(isPublic).map((path) => [path, "sitemap"]),
    ...LEGACY_PATHS.map((path) => [path, "legacy"]),
    ...expected.map((path) => [path, "expected"]),
  ];
  const { pages, boundaryLinks } = await crawl(options.base, seeds, internalOrigins);
  const linked = await boundaryStatuses(options.base, boundaryLinks);
  const served = pages.filter((page) => page.finalStatus === 200 && page.redirects.length === 0);
  const result = {
    capturedAt: new Date().toISOString(),
    base: options.base,
    userAgent: USER_AGENT,
    publicRoots: ["/", ...PUBLIC_ROOTS.map((root) => `/${root}`)],
    localePrefixes: { en: "", ...Object.fromEntries(Object.entries(LOCALE_PREFIXES).map(([prefix, locale]) => [locale, prefix])) },
    counts: {
      pages: pages.length,
      served200: served.length,
      servedByLocale: countBy(served, "locale"),
      redirects: pages.filter((page) => page.redirects.length > 0).length,
      errors: pages.filter((page) => page.finalStatus >= 400).length,
      notInSitemap: pages.filter((page) => !page.sources.includes("sitemap")).map((page) => page.path),
    },
    sitemap: { status: sitemap.status, urls: sitemap.urls, origins: sitemap.origins },
    robots,
    boundary: { appRouteRoots: appRouteRoots(), linkedFromPublicPages: linked },
    pages,
  };
  const writeUrls = () => writeFileSync(join(options.out, "urls.json"), `${JSON.stringify(result, null, 2)}\n`);
  writeUrls();
  console.log(`urls.json: ${pages.length} public paths, ${served.length} served 200 ${JSON.stringify(result.counts.servedByLocale)}, ${result.counts.redirects} redirects, ${result.counts.errors} errors`);
  if (options.screenshots) {
    result.screenshots = await takeScreenshots(options.base, options.out);
    writeUrls();
  }
  if (options.lighthouse > 0) {
    const lighthouse = await runLighthouse(options.base, options.lighthouse);
    writeFileSync(join(options.out, "lighthouse.json"), `${JSON.stringify({ capturedAt: new Date().toISOString(), base: options.base, ...lighthouse }, null, 2)}\n`);
    for (const page of lighthouse.pages) console.log(`median ${page.path} ${JSON.stringify(page.median)}`);
  }
  console.log(`wrote ${options.out}`);
}

await main();
