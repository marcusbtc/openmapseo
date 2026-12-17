import "server-only";

import { createHash } from "crypto";

import type { ConnectableNetwork } from "@/features/connections/catalog";
import { ConnectionError } from "@/features/connections/types";

export type JsonResponse = { status: number; body: unknown; headers: Headers };

const TIMEOUT_MS = 15_000;
const MAX_ERROR_TEXT = 220;
const TOKEN_LIKE = /\b(EAA|IGAA|IG|AIza|ya29\.|1\/\/|AAAA)[\w.\-%/]{12,}/g;

export function redactTokens(text: unknown, secrets: Array<string | null | undefined>): string {
  let redacted = typeof text === "string" ? text : "";
  for (const secret of secrets) {
    if (secret && secret.length >= 6) redacted = redacted.split(secret).join("•••");
  }
  return redacted.replace(TOKEN_LIKE, "•••").replace(/\s+/g, " ").trim().slice(0, MAX_ERROR_TEXT);
}

export function tokenFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function requestJson(
  network: ConnectableNetwork,
  url: string,
  options: { headers?: Record<string, string>; method?: "GET" | "POST"; body?: string; timeoutMs?: number } = {},
): Promise<JsonResponse> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers: { Accept: "application/json", ...options.headers },
      body: options.body,
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ConnectionError(network, "unavailable", timedOut ? "demorou" : "naoRespondeu");
  }
  return { status: response.status, body: parseJson(await response.text()), headers: response.headers };
}

export function pick(source: unknown, ...path: Array<string | number>): unknown {
  let current: unknown = source;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

export function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
