import "server-only";

import { requestIp } from "@/features/access/signup";
import { limitExceeded, secondsUntilReset } from "@/platform/rate-limit";

export type Limit = { bucket: string; max: number; windowMs: number };

export const REGISTER_LIMIT: Limit = { bucket: "oauth-register", max: 300, windowMs: 60 * 60_000 };
export const TOKEN_LIMIT: Limit = { bucket: "oauth-token", max: 600, windowMs: 60_000 };
export const AUTHORIZE_LIMIT: Limit = { bucket: "oauth-authorize", max: 30, windowMs: 60_000 };

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

export function oauthJson(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...CORS, ...headers } });
}

export function publicJson(body: unknown): Response {
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=300", ...CORS } });
}

export function oauthError(error: string, description: string, status = 400): Response {
  return oauthJson({ error, error_description: description }, status);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export function clientIp(headers: Headers): string {
  return requestIp(headers) ?? "direct";
}

export function overLimit(limit: Limit, ip: string): boolean {
  return limitExceeded(limit.bucket, ip, limit.max, limit.windowMs);
}

export function rateLimited(limit: Limit, ip: string): Response {
  const retry = secondsUntilReset(limit.bucket, ip) ?? Math.ceil(limit.windowMs / 1000);
  return oauthJson({ error: "rate_limited", error_description: "Too many requests from this address. Try again shortly." }, 429, { "Retry-After": String(retry) });
}
