import "server-only";

import { checkAddress, checkOutsideUrl, type Lookup } from "@/platform/outside/address";
import { systemLookup } from "@/platform/outside/connection";
import { requestPage } from "@/platform/outside/page";

import { sameSite, type FetchAnswer, type Fetcher } from "./crawl";
import { CRAWLER_AGENT } from "./robots";

export const CRAWL_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const READABLE = /html|xml|text\/plain/i;

export const CRAWLER_HEADERS: Record<string, string> = {
  "User-Agent": `Mozilla/5.0 (compatible; ${CRAWLER_AGENT}/1.0; +https://openmapseo.com)`,
  Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
  "Accept-Encoding": "gzip, deflate, br",
};

export class CrawlBlocked extends Error {
  constructor(readonly reason: "url" | "private" | "dns" | "offsite") {
    super(reason);
  }
}

function siteUrl(raw: string, start: string): URL {
  const checked = checkOutsideUrl(raw);
  if (!checked.ok) throw new CrawlBlocked(checked.code);
  if (!sameSite(checked.url.toString(), start)) throw new CrawlBlocked("offsite");
  return checked.url;
}

export async function guardedUrl(raw: string, start: string, lookup: Lookup = systemLookup): Promise<{ url: URL; address: string; family: number }> {
  const url = siteUrl(raw, start);
  const resolved = await checkAddress(url.hostname, lookup);
  if (!resolved.ok) throw new CrawlBlocked(resolved.code);
  return { url, address: resolved.address, family: resolved.family };
}

export function guardedFetcher(start: string, lookup?: Lookup): Fetcher {
  return async (address: string): Promise<FetchAnswer> => {
    const began = Date.now();
    let current = address;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const url = siteUrl(current, start);
      const answer = await requestPage(url, { headers: CRAWLER_HEADERS, signal: AbortSignal.timeout(CRAWL_TIMEOUT_MS), lookup, readable: READABLE });
      if (answer.status >= 300 && answer.status < 400 && answer.location) {
        const next = new URL(answer.location, url).toString();
        if (!sameSite(next, start)) return { url: url.toString(), status: answer.status, contentType: "", body: "", ms: Date.now() - began };
        current = next;
        continue;
      }
      return { url: url.toString(), status: answer.status, contentType: answer.type, body: answer.body, ms: Date.now() - began };
    }
    return { url: current, status: 310, contentType: "", body: "", ms: Date.now() - began };
  };
}

export async function readRobots(start: string, fetcher: Fetcher): Promise<string | null> {
  try {
    const answer = await fetcher(new URL("/robots.txt", start).toString());
    return answer.status >= 200 && answer.status < 300 ? answer.body.slice(0, 200_000) : null;
  } catch {
    return null;
  }
}
