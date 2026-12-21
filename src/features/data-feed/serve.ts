import "server-only";

import { limitExceeded, secondsUntilReset } from "@/platform/rate-limit";

import { feedCsv, feedJson, feedRows, isFeedTable } from "./tables";
import { feedAccount } from "./token";

export const FEED_PER_HOUR = 120;
export const FEED_IP_PER_HOUR = 600;
const HOUR = 3_600_000;

const BASE_HEADERS = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(`${text}\n`, { status, headers: { ...BASE_HEADERS, "content-type": "text/plain; charset=utf-8", ...extra } });
}

function tokenOf(req: Request): string | null {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("token");
  if (fromQuery) return fromQuery.trim();
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)\s*$/)?.[1];
  return bearer ?? null;
}

function clientIp(req: Request): string | null {
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

export async function answerFeed(req: Request, file: string): Promise<Response> {
  const match = file.match(/^([a-z-]+)\.(csv|json)$/);
  const ip = clientIp(req);
  if (ip && limitExceeded("data-feed-ip", ip, FEED_IP_PER_HOUR, HOUR)) return plain(429, "Too many requests. Try again later.", { "Retry-After": String(secondsUntilReset("data-feed-ip", ip) ?? 3600) });
  const owner = await feedAccount(tokenOf(req));
  if (!owner) return plain(401, "Missing, wrong or revoked feed token.");
  if (!match || !isFeedTable(match[1])) return plain(404, "Unknown table. Use grids, campaign-runs, reviews-daily, insights-daily, health or credits, ending in .csv or .json.");
  if (limitExceeded("data-feed", owner.tokenId, FEED_PER_HOUR, HOUR)) return plain(429, "Too many requests for this feed. Try again later.", { "Retry-After": String(secondsUntilReset("data-feed", owner.tokenId) ?? 3600) });
  const table = match[1];
  const rows = await feedRows(owner.accountId, table);
  if (match[2] === "json") return new Response(JSON.stringify(feedJson(table, rows)), { headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8" } });
  return new Response(feedCsv(rows), { headers: { ...BASE_HEADERS, "content-type": "text/csv; charset=utf-8", "content-disposition": `inline; filename="${table}.csv"` } });
}
