import { callDataForSeo, BUSINESS_INFO_LIVE_COST, type DataForSeoAccess, type DataForSeoCall } from "@/platform/dataforseo/client";
import { identityFromDataForSeo, manualIdentity } from "@/features/gbp/identity";

export type ProfileRequest = {
  cid: string | null;
  placeId: string | null;
  latitude: number | null;
  longitude: number | null;
  search: string | null;
  invite: boolean;
  kgId: string | null;
};

export type ExtensionListing = {
  name: string | null;
  category: string | null;
  claimed: boolean | null;
  invite: boolean;
  placeId: string | null;
  cid: string | null;
  latitude: number | null;
  longitude: number | null;
  kgId: string | null;
  source: "dataforseo" | "page";
};

const KEYS = new Set(["cid", "placeId", "latitude", "longitude", "search", "invite", "kgId"]);

export function readProfileBody(raw: unknown): { ok: true; request: ProfileRequest } | { ok: false; code: "body" } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, code: "body" };
  const fields = raw as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!KEYS.has(key)) return { ok: false, code: "body" };
  }
  const cid = text(fields.cid, /^[0-9]{1,30}$/);
  const placeId = text(fields.placeId, /^[A-Za-z0-9_-]{8,200}$/);
  const search = text(fields.search, /^[^<]{1,200}$/);
  const kgId = text(fields.kgId, /^[A-Za-z0-9_:/.-]{1,80}$/);
  const latitude = number(fields.latitude, -90, 90);
  const longitude = number(fields.longitude, -180, 180);
  if (fields.cid != null && cid === null) return { ok: false, code: "body" };
  if (fields.placeId != null && placeId === null) return { ok: false, code: "body" };
  if (fields.search != null && search === null) return { ok: false, code: "body" };
  if (fields.kgId != null && kgId === null) return { ok: false, code: "body" };
  if (fields.latitude != null && latitude === null) return { ok: false, code: "body" };
  if (fields.longitude != null && longitude === null) return { ok: false, code: "body" };
  if (fields.invite != null && typeof fields.invite !== "boolean") return { ok: false, code: "body" };
  if (!cid && !placeId && latitude === null && !search) return { ok: false, code: "body" };
  return {
    ok: true,
    request: { cid, placeId, latitude, longitude, search, invite: fields.invite === true, kgId },
  };
}

function text(value: unknown, rule: RegExp): string | null {
  if (typeof value !== "string" || !rule.test(value)) return null;
  return value;
}

function number(value: unknown, minimum: number, maximum: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) return null;
  return value;
}

export function buildCall(request: ProfileRequest): DataForSeoCall | null {
  const keyword = request.placeId ? `place_id:${request.placeId}` : request.cid ? `cid:${request.cid}` : request.search;
  if (!keyword) return null;
  return {
    endpoint: "business_data/google/my_business_info/live",
    quotedCostMicroUsd: BUSINESS_INFO_LIVE_COST,
    body: [
      {
        keyword,
        language_code: "en",
        ...(request.latitude != null && request.longitude != null ? { location_coordinate: `${request.latitude},${request.longitude}` } : {}),
      },
    ],
  };
}

export function listingOf(request: ProfileRequest, body: unknown | null): ExtensionListing {
  const base = manualIdentity({
    nome: " ",
    cidade: null,
    linkMaps: null,
    mapsHint: { cid: request.cid, placeId: request.placeId, name: null, latitude: request.latitude, longitude: request.longitude },
  });
  const identity = body ? identityFromDataForSeo(body, base) : base;
  const fromServer = identity.origem === "dataforseo";
  return {
    name: fromServer ? identity.nome : null,
    category: fromServer ? identity.categoria : null,
    claimed: fromServer ? identity.reivindicado : null,
    invite: request.invite,
    placeId: identity.placeId,
    cid: identity.cid,
    latitude: request.latitude,
    longitude: request.longitude,
    kgId: request.kgId,
    source: fromServer ? "dataforseo" : "page",
  };
}

export async function queryProfile(
  request: ProfileRequest,
  deps: { fetch: typeof fetch; access: DataForSeoAccess | null },
): Promise<ExtensionListing> {
  const call = buildCall(request);
  if (!call || !deps.access) return listingOf(request, null);
  const response = await callDataForSeo(call, { fetch: deps.fetch, access: deps.access });
  return listingOf(request, response.registro.ok ? response.body : null);
}
