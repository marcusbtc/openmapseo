import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";

import { checkAddress, checkUrl, type Lookup } from "./address";

export type SendRequest = { url: string; body: string; headers: Record<string, string> };
export type SendAnswer = { status: number | null; error: string | null; permanent: boolean };
export type Sender = (request: SendRequest) => Promise<SendAnswer>;

const TIMEOUT_MS = 10_000;

export const systemLookup: Lookup = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((answer) => ({ address: answer.address, family: answer.family }));

export const isProduction = () => process.env.NODE_ENV === "production";

export function pinned(address: string, family: number): LookupFunction {
  return (_host, options, callback) => {
    if (options && typeof options === "object" && "all" in options && options.all) (callback as unknown as (error: null, list: Array<{ address: string; family: number }>) => void)(null, [{ address, family }]);
    else callback(null, address, family);
  };
}

export function pinnedSender(lookup: Lookup = systemLookup, production: () => boolean = isProduction): Sender {
  return async ({ url, body, headers }) => {
    const checked = checkUrl(url, { production: production() });
    if (!checked.ok) return { status: null, error: checked.code, permanent: true };
    const resolved = await checkAddress(checked.url.hostname, lookup);
    if (!resolved.ok) return { status: null, error: resolved.code, permanent: resolved.code === "private" };
    const client = checked.url.protocol === "https:" ? https : http;
    return new Promise<SendAnswer>((resolve) => {
      const request = client.request(
        checked.url,
        { method: "POST", headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) }, lookup: pinned(resolved.address, resolved.family), timeout: TIMEOUT_MS },
        (response) => {
          response.resume();
          response.on("end", () => {
            const status = response.statusCode ?? 0;
            resolve({ status, error: status >= 200 && status < 300 ? null : `http ${status}`, permanent: false });
          });
        },
      );
      request.on("timeout", () => request.destroy(new Error("timeout")));
      request.on("error", (error) => resolve({ status: null, error: error.message.slice(0, 120) || "network", permanent: false }));
      request.end(body);
    });
  };
}
