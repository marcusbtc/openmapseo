#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runLighthouse, takeScreenshots } from "./site-baseline/browser.mjs";
import { USER_AGENT, appRouteRoots, boundaryStatuses, crawl, readRobots, readSitemap } from "./site-baseline/crawl.mjs";
import { LOCALE_PREFIXES, PUBLIC_ROOTS, isPublic } from "./site-baseline/html.mjs";

const USAGE = `Usage: node scripts/site-baseline.mjs <base-url> [--out <dir>] [--expect <urls.json>] [--lighthouse <runs>] [--no-screenshots]

Captures the public site at <base-url>: every public URL in every locale with its SEO tags,
full-page screenshots at three widths, and optionally Lighthouse medians.

  --out <dir>          where urls.json, screenshots/ and lighthouse.json go (default: $TMPDIR/site-baseline)
  --expect <urls.json> also visit every page path listed in an earlier urls.json
  --lighthouse <runs>  run Lighthouse 12 (mobile, performance + accessibility) this many times per page
  --no-screenshots     skip the screenshots
  CHROME_PATH          Chrome binary (default: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome)`;

const LEGACY_PATHS = ["/google-business-profile", "/pt/google-business-profile", "/es/google-business-profile"];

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
