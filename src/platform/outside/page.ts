import "server-only";

import http from "node:http";
import https from "node:https";
import type { Readable } from "node:stream";
import zlib from "node:zlib";

import type { Lookup } from "./address";
import { guardedConnection } from "./connection";

const MAX_BYTES = 1_500_000;

export type PageAnswer = { status: number; type: string; location: string | null; body: string };

type PageRequest = { headers: Record<string, string>; signal: AbortSignal; lookup?: Lookup; readable?: RegExp };

function decoded(response: http.IncomingMessage): Readable {
  const encoding = String(response.headers["content-encoding"] ?? "").trim().toLowerCase();
  if (encoding === "gzip" || encoding === "x-gzip") return response.pipe(zlib.createGunzip());
  if (encoding === "deflate") return response.pipe(zlib.createInflate());
  if (encoding === "br") return response.pipe(zlib.createBrotliDecompress());
  return response;
}

function textOf(bytes: Buffer, type: string): string {
  const inHeader = type.match(/charset=["']?([\w-]+)/i)?.[1];
  const inPage = bytes.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(inHeader ?? inPage ?? "utf-8").decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

export function requestPage(url: URL, { headers, signal, lookup, readable }: PageRequest): Promise<PageAnswer> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(url, { method: "GET", headers, signal, ...guardedConnection(lookup) }, (response) => {
      const status = response.statusCode ?? 0;
      const type = String(response.headers["content-type"] ?? "");
      const location = response.headers.location ?? null;
      const answer = (body: string) => resolve({ status, type, location, body });
      if (status >= 300 && status < 400) {
        response.resume();
        return answer("");
      }
      if (readable && !readable.test(type || "text/html")) {
        response.destroy();
        return answer("");
      }
      const stream = decoded(response);
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () => answer(textOf(Buffer.concat(chunks), type));
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          stream.destroy();
          response.destroy();
          finish();
        } else chunks.push(chunk);
      });
      stream.on("end", finish);
      stream.on("error", (error) => (chunks.length ? finish() : reject(error)));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end();
  });
}
