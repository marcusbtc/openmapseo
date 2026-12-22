import { existsSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { PUBLIC_ROOTS, decodeEntities, isPublic, linksOf, messagesPayload, normalizePath, readTags, splitLocale } from "./html.mjs";

export const USER_AGENT = "site-baseline/1";
const FETCH_CONCURRENCY = 4;
const MAX_REDIRECTS = 10;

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

export async function readSitemap(base) {
  const response = await fetchFollowing(base, "/sitemap.xml");
  const locations = [...response.body.toString().matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(decodeEntities(match[1].trim())));
  return {
    status: response.finalStatus,
    urls: locations.length,
    origins: [...new Set(locations.map((url) => url.origin))],
    paths: locations.map((url) => normalizePath(url.pathname)),
  };
}

export async function readRobots(base) {
  const response = await fetchFollowing(base, "/robots.txt");
  return { status: response.finalStatus, body: response.body.toString() };
}

export function appRouteRoots() {
  const appDir = new URL("../../src/app/", import.meta.url);
  if (!existsSync(appDir)) return [];
  return readdirSync(appDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("(") && !PUBLIC_ROOTS.includes(entry.name))
    .map((entry) => `/${entry.name}`)
    .sort();
}

export async function crawl(base, seeds, internalOrigins) {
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

export async function boundaryStatuses(base, boundaryLinks) {
  const entries = [...boundaryLinks.entries()].sort(([a], [b]) => a.localeCompare(b));
  return inPool(entries, FETCH_CONCURRENCY, async ([path, linkCount]) => {
    const response = await fetch(new URL(path, base), { redirect: "manual", headers: { "user-agent": USER_AGENT } });
    await response.arrayBuffer();
    return { path, status: response.status, location: response.headers.get("location"), linkCount };
  });
}
