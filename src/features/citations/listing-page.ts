import "server-only";

import { checkOutsideUrl, type Lookup } from "@/platform/outside/address";
import { requestPage } from "@/platform/outside/page";

import { htmlText } from "./check";
import { urlDirectory } from "./directories";

const TIMEOUT_MS = 6_000;
const PAGE_LIMIT = 600_000;
const TEXT_LIMIT = 60_000;
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; OpenMapSEO-citations/1.0)",
  Accept: "text/html",
  "Accept-Encoding": "gzip, deflate, br",
};

export async function readListingPage(address: string, lookup?: Lookup): Promise<string | null> {
  const checked = checkOutsideUrl(address);
  if (!checked.ok || checked.url.protocol !== "https:" || !urlDirectory(address)) return null;
  try {
    const page = await requestPage(checked.url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS), lookup, readable: /text\/html/i });
    if (page.status < 200 || page.status >= 300 || !page.type.includes("text/html")) return null;
    return htmlText(page.body.slice(0, PAGE_LIMIT)).slice(0, TEXT_LIMIT);
  } catch {
    return null;
  }
}
