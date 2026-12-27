import "server-only";

import type { Lookup } from "@/platform/outside/address";
import { RefusedAddress } from "@/platform/outside/connection";
import { requestPage, type PageAnswer } from "@/platform/outside/page";

import { allowedUrl } from "./network";
import type { PageReader } from "./read-site";
import { refusedPage } from "./refusal";

export type FetchedPage = {
  url: string;
  status: number;
  type: string;
  html: string;
  ms: number;
  chain: string[];
  refused: boolean;
  asBrowser: boolean;
};

export type FetchNetwork = { allow: (raw: string) => URL | null; lookup?: Lookup };

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 12_000;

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

const PUBLIC_NETWORK: FetchNetwork = { allow: allowedUrl };

async function fetchWith(address: string, headers: Record<string, string>, network: FetchNetwork, asBrowser: boolean): Promise<FetchedPage> {
  let url = network.allow(address);
  if (!url) throw new SearchError("endereco");
  const start = Date.now();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const chain = [url.toString()];
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    let r: PageAnswer;
    try {
      r = await requestPage(url, { headers, signal, lookup: network.lookup });
    } catch (e) {
      if (e instanceof RefusedAddress && e.code === "private") throw new SearchError("bloqueado");
      if (signal.aborted || (e as NodeJS.ErrnoException)?.code === "ABORT_ERR") throw new SearchError("tempo");
      throw new SearchError("rede");
    }
    if (r.status >= 300 && r.status < 400 && r.location) {
      const next = network.allow(new URL(r.location, url).toString());
      if (!next) throw new SearchError("bloqueado");
      url = next;
      chain.push(url.toString());
      continue;
    }
    return { url: url.toString(), status: r.status, type: r.type, html: r.body, ms: Date.now() - start, chain, refused: refusedPage(r.status, r.body), asBrowser };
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
      return { url: p.url, status: p.status, html: READABLE.test(p.type) ? p.html : "", ms: p.ms, refused: p.refused, asBrowser: p.asBrowser };
    } catch {
      return { url: address, status: 0, html: "", ms: 0, refused: false, asBrowser };
    }
  };
}
