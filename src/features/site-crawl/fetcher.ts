import "server-only";

import http from "node:http";
import https from "node:https";
import type { Readable } from "node:stream";
import zlib from "node:zlib";

import { checkAddress, checkUrl, type Lookup } from "@/features/webhooks/address";
import { pinned, systemLookup } from "@/features/webhooks/transport";

import { sameSite, type FetchAnswer, type Fetcher } from "./crawl";
import { CRAWLER_AGENT } from "./robots";

export const CRAWL_TIMEOUT_MS = 15_000;
const MAX_BYTES = 1_500_000;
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

function decoded(res: http.IncomingMessage): Readable {
  const encoding = String(res.headers["content-encoding"] ?? "").trim().toLowerCase();
  if (encoding === "gzip" || encoding === "x-gzip") return res.pipe(zlib.createGunzip());
  if (encoding === "deflate") return res.pipe(zlib.createInflate());
  if (encoding === "br") return res.pipe(zlib.createBrotliDecompress());
  return res;
}

function charsetOf(type: string, head: Buffer): string {
  return (type.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8").toLowerCase();
}

type Raw = { status: number; type: string; location: string | null; body: string };

function requestOnce(url: URL, address: string, family: number): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(url, { method: "GET", headers: CRAWLER_HEADERS, lookup: pinned(address, family), timeout: CRAWL_TIMEOUT_MS, signal: AbortSignal.timeout(CRAWL_TIMEOUT_MS) }, (res) => {
      const status = res.statusCode ?? 0;
      const type = String(res.headers["content-type"] ?? "");
      const location = typeof res.headers.location === "string" ? res.headers.location : null;
      if ((status >= 300 && status < 400) || !READABLE.test(type || "text/html")) {
        res.resume();
        return resolve({ status, type, location, body: "" });
      }
      const stream = decoded(res);
      const chunks: Buffer[] = [];
      let total = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        const buf = Buffer.concat(chunks);
        let body: string;
        try {
          body = new TextDecoder(charsetOf(type, buf)).decode(buf);
        } catch {
          body = buf.toString("utf8");
        }
        resolve({ status, type, location, body });
      };
      stream.on("data", (b: Buffer) => {
        if (done) return;
        total += b.length;
        if (total > MAX_BYTES) {
          finish();
          res.destroy();
          return;
        }
        chunks.push(b);
      });
      stream.on("end", finish);
      stream.on("error", (e) => (chunks.length ? finish() : reject(e)));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

export async function guardedUrl(raw: string, start: string, lookup: Lookup): Promise<{ url: URL; address: string; family: number }> {
  const checked = checkUrl(raw, { production: false });
  if (!checked.ok) throw new CrawlBlocked(checked.code === "private" ? "private" : "url");
  if (checked.url.port && checked.url.port !== "80" && checked.url.port !== "443") throw new CrawlBlocked("url");
  if (!sameSite(checked.url.toString(), start)) throw new CrawlBlocked("offsite");
  const resolved = await checkAddress(checked.url.hostname, lookup);
  if (!resolved.ok) throw new CrawlBlocked(resolved.code);
  return { url: checked.url, address: resolved.address, family: resolved.family };
}

export function guardedFetcher(start: string, lookup: Lookup = systemLookup): Fetcher {
  return async (address: string): Promise<FetchAnswer> => {
    const began = Date.now();
    let current = address;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const target = await guardedUrl(current, start, lookup);
      const raw = await requestOnce(target.url, target.address, target.family);
      if (raw.status >= 300 && raw.status < 400 && raw.location) {
        const next = new URL(raw.location, target.url).toString();
        if (!sameSite(next, start)) return { url: target.url.toString(), status: raw.status, contentType: "", body: "", ms: Date.now() - began };
        current = next;
        continue;
      }
      return { url: target.url.toString(), status: raw.status, contentType: raw.type, body: raw.body, ms: Date.now() - began };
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
