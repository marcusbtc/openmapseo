import { readMapsLink } from "@/features/gbp/maps";

import { isPlaceId } from "./types";

export { isCid } from "./types";

export type PlaceInput = { kind: "id"; id: string } | { kind: "short"; url: string } | { kind: "no_id" } | { kind: "invalid" };

export type ResolvedPlace = { ok: true; id: string } | { ok: false; code: "invalid" | "unresolved" | "no_id" };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type FollowDeps = { fetch?: Fetch; timeoutMs?: number; hops?: number };

const FOLLOW_TIMEOUT_MS = 5_000;
const FOLLOW_HOPS = 5;

function idOf(url: string): string | null {
  const hint = readMapsLink(url);
  return hint?.placeId ?? hint?.cid ?? null;
}

function looksLikeLink(raw: string): boolean {
  return /^https?:\/\//i.test(raw) || /^(maps\.app\.goo\.gl|goo\.gl|g\.page|(www\.)?google\.[a-z.]+|maps\.google\.[a-z.]+)\//i.test(raw);
}

export function readPlaceInput(raw: string): PlaceInput {
  const text = raw.trim();
  const cid = text.match(/^cid:(\d{8,20})$/i)?.[1];
  if (cid) return { kind: "id", id: cid };
  if (!looksLikeLink(text)) return isPlaceId(text) ? { kind: "id", id: text } : { kind: "invalid" };
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  const hint = readMapsLink(url);
  if (!hint) return { kind: "invalid" };
  const id = hint.placeId ?? hint.cid;
  if (id) return { kind: "id", id };
  return shortHost(new URL(url)) ? { kind: "short", url } : { kind: "no_id" };
}

function shortHost(url: URL): boolean {
  const host = url.hostname;
  return host === "maps.app.goo.gl" || host === "g.page" || host.endsWith(".g.page") || host === "g.co" || ((host === "goo.gl" || host.endsWith(".goo.gl")) && url.pathname.startsWith("/maps"));
}

function googleHost(url: URL): boolean {
  const host = url.hostname;
  return url.protocol === "https:" && (shortHost(url) || host === "goo.gl" || /^(?:[a-z0-9-]+\.)*google\.(?:com|com\.[a-z]{2}|[a-z]{2})$/.test(host));
}

export async function followMapsLink(start: string, deps: FollowDeps = {}): Promise<string | null> {
  const f = deps.fetch ?? fetch;
  const signal = AbortSignal.timeout(deps.timeoutMs ?? FOLLOW_TIMEOUT_MS);
  let current: URL;
  try {
    current = new URL(start);
  } catch {
    return null;
  }
  for (let hop = 0; hop < (deps.hops ?? FOLLOW_HOPS); hop += 1) {
    if (!googleHost(current)) return null;
    const continued = current.hostname === "consent.google.com" ? current.searchParams.get("continue") : null;
    if (continued) {
      try {
        current = new URL(continued);
      } catch {
        return null;
      }
      if (idOf(current.href)) return current.href;
      continue;
    }
    let response: Response;
    try {
      response = await f(current.href, { method: "GET", redirect: "manual", signal, headers: { Accept: "text/html" }, cache: "no-store" });
    } catch {
      return null;
    }
    const location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    if (!location) return null;
    try {
      current = new URL(location, current);
    } catch {
      return null;
    }
    if (googleHost(current) && idOf(current.href)) return current.href;
  }
  return null;
}

export async function resolvePlaceInput(raw: string, deps: FollowDeps = {}): Promise<ResolvedPlace> {
  const read = readPlaceInput(raw);
  if (read.kind === "id") return { ok: true, id: read.id };
  if (read.kind === "invalid" || read.kind === "no_id") return { ok: false, code: read.kind };
  const full = await followMapsLink(read.url, deps);
  const id = full ? idOf(full) : null;
  return id ? { ok: true, id } : { ok: false, code: "unresolved" };
}
