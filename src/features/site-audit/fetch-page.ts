import "server-only";

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";

import { blockedIp, allowedUrl } from "./network";
import type { PageReader } from "./read-site";
import { refusedPage } from "./refusal";

export type FetchedPage = {
  url: string;
  status: number;
  tipo: string;
  html: string;
  ms: number;
  chain: string[];
  refused: boolean;
  asBrowser: boolean;
};

export type FetchNetwork = { allow: (raw: string) => URL | null; lookup: LookupFunction | undefined };

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 5;
const TEMPO_MS = 12_000;

export const AUDIT_AGENT = "Mozilla/5.0 (compatible; OpenMapSEO-Audit/1.0; +https://openmapseo.com)";

const AUDIT_HEADERS: Record<string, string> = {
  "User-Agent": AUDIT_AGENT,
  Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
  "Accept-Encoding": "gzip, deflate, br",
};

export const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "Accept-Language": "en-US,en;q=0.9,pt-BR;q=0.8,pt;q=0.7,es;q=0.6",
  "Accept-Encoding": "gzip, deflate, br",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
  "Sec-Ch-Ua": '"Google Chrome";v="143", "Chromium";v="143", "Not A(Brand";v="24"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"macOS"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
};

export class SearchError extends Error {
  constructor(readonly reason: "endereco" | "bloqueado" | "tempo" | "rede" | "grande") {
    super(reason);
  }
}

const safeLookup: LookupFunction = (host, options, cb) => {
  dnsLookup(host, { ...options, all: true }, (err, enderecos) => {
    if (err) return cb(err, "", 0);
    const list = (Array.isArray(enderecos) ? enderecos : [enderecos]) as LookupAddress[];
    if (!list.length || list.some((e) => blockedIp(e.address))) {
      const e = new Error("blocked address") as NodeJS.ErrnoException;
      e.code = "EBLOQUEADO";
      return cb(e, "", 0);
    }
    if ((options as { all?: boolean }).all) return (cb as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    cb(null, list[0].address, list[0].family);
  });
};

export const PUBLIC_NETWORK: FetchNetwork = { allow: allowedUrl, lookup: safeLookup };

function decodeBody(buf: Buffer, kind: string): string {
  const doCabecalho = kind.match(/charset=["']?([\w-]+)/i)?.[1];
  const doHtml = buf.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  const charset = (doCabecalho ?? doHtml ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return buf.toString("utf8");
  }
}

function decodedStream(res: http.IncomingMessage): Readable {
  const encoding = String(res.headers["content-encoding"] ?? "").trim().toLowerCase();
  if (encoding === "gzip" || encoding === "x-gzip") return res.pipe(zlib.createGunzip());
  if (encoding === "deflate") return res.pipe(zlib.createInflate());
  if (encoding === "br") return res.pipe(zlib.createBrotliDecompress());
  return res;
}

type RawAnswer = { status: number; tipo: string; local: string | null; html: string };

function requestOne(url: URL, signal: AbortSignal, headers: Record<string, string>, lookup: LookupFunction | undefined): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(url, { method: "GET", ...(lookup ? { lookup } : {}), signal, headers }, (res) => {
      const status = res.statusCode ?? 0;
      const kind = String(res.headers["content-type"] ?? "");
      const local = typeof res.headers.location === "string" ? res.headers.location : null;
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, tipo: kind, local, html: "" });
      }
      const body = decodedStream(res);
      const chunks: Buffer[] = [];
      let total = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve({ status, tipo: kind, local, html: decodeBody(Buffer.concat(chunks), kind) });
      };
      body.on("data", (b: Buffer) => {
        if (done) return;
        total += b.length;
        if (total > MAX_BYTES) {
          finish();
          res.destroy();
          return;
        }
        chunks.push(b);
      });
      body.on("end", finish);
      body.on("error", (e) => (chunks.length ? finish() : reject(e)));
      res.on("error", (e) => (done ? undefined : reject(e)));
    });
    req.on("error", reject);
    req.end();
  });
}

async function fetchWith(address: string, headers: Record<string, string>, network: FetchNetwork, asBrowser: boolean): Promise<FetchedPage> {
  let url = network.allow(address);
  if (!url) throw new SearchError("endereco");
  const start = Date.now();
  const signal = AbortSignal.timeout(TEMPO_MS);
  const chain = [url.toString()];
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    let r: RawAnswer;
    try {
      r = await requestOne(url, signal, headers, network.lookup);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException)?.code;
      if (code === "EBLOQUEADO") throw new SearchError("bloqueado");
      if (signal.aborted || code === "ABORT_ERR") throw new SearchError("tempo");
      throw new SearchError("rede");
    }
    if (r.status >= 300 && r.status < 400 && r.local) {
      const next = network.allow(new URL(r.local, url).toString());
      if (!next) throw new SearchError("bloqueado");
      url = next;
      chain.push(url.toString());
      continue;
    }
    return { url: url.toString(), status: r.status, tipo: r.tipo, html: r.html, ms: Date.now() - start, chain, refused: refusedPage(r.status, r.html), asBrowser };
  }
  throw new SearchError("rede");
}

export async function fetchPage(address: string, { network = PUBLIC_NETWORK, asBrowser = false }: { network?: FetchNetwork; asBrowser?: boolean } = {}): Promise<FetchedPage> {
  if (asBrowser) return fetchWith(address, BROWSER_HEADERS, network, true);
  const first = await fetchWith(address, AUDIT_HEADERS, network, false);
  if (!first.refused) return first;
  const second = await fetchWith(address, BROWSER_HEADERS, network, true).catch(() => null);
  return second ?? first;
}

const READABLE = /html|xml|^$/i;

export function pageReader(network: FetchNetwork = PUBLIC_NETWORK): PageReader {
  return async (address, asBrowser) => {
    try {
      const p = await fetchPage(address, { network, asBrowser });
      return { url: p.url, status: p.status, html: READABLE.test(p.tipo) ? p.html : "", ms: p.ms, refused: p.refused, asBrowser: p.asBrowser };
    } catch {
      return { url: address, status: 0, html: "", ms: 0, refused: false, asBrowser };
    }
  };
}
