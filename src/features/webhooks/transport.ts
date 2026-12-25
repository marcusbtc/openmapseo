import "server-only";

import http from "node:http";
import https from "node:https";

import type { Lookup } from "@/platform/outside/address";
import { guardedConnection, RefusedAddress } from "@/platform/outside/connection";

import { checkUrl } from "./address";

export type SendRequest = { url: string; body: string; headers: Record<string, string> };
export type SendAnswer = { status: number | null; error: string | null; permanent: boolean };
export type Sender = (request: SendRequest) => Promise<SendAnswer>;

const TIMEOUT_MS = 10_000;

export const isProduction = () => process.env.NODE_ENV === "production";

function failed(error: NodeJS.ErrnoException): SendAnswer {
  if (error instanceof RefusedAddress) return { status: null, error: error.code, permanent: error.code === "private" };
  return { status: null, error: error.message.slice(0, 120) || error.code || "network", permanent: false };
}

export function pinnedSender(lookup?: Lookup, production: () => boolean = isProduction): Sender {
  return async ({ url, body, headers }) => {
    const checked = checkUrl(url, { production: production() });
    if (!checked.ok) return { status: null, error: checked.code, permanent: true };
    const client = checked.url.protocol === "https:" ? https : http;
    return new Promise<SendAnswer>((resolve) => {
      const request = client.request(
        checked.url,
        { method: "POST", headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) }, timeout: TIMEOUT_MS, ...guardedConnection(lookup) },
        (response) => {
          response.resume();
          response.on("end", () => {
            const status = response.statusCode ?? 0;
            resolve({ status, error: status >= 200 && status < 300 ? null : `http ${status}`, permanent: false });
          });
        },
      );
      request.on("timeout", () => request.destroy(new Error("timeout")));
      request.on("error", (error) => resolve(failed(error)));
      request.end(body);
    });
  };
}
