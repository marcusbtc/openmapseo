import QRCode from "qrcode";

import { price } from "@/features/categories/price";

export type Target = {
  mode: "keyword" | "profile" | null;
  placeId: string | null;
  cid: string | null;
  featureId: string | null;
  keyword: string | null;
  latitude: number | null;
  longitude: number | null;
  name: string | null;
  hotel: boolean;
  limit: number | null;
};

type Search = Record<string, string | string[] | undefined>;

export const COST = {
  categories: price("palavra").charge,
  reviewsPer100: 2,
  reviewsLimit: 1000,
  posts: 5,
  card: 0,
} as const;

export function reviewsCost(limit: number): number {
  return Math.ceil(limit / 100) * COST.reviewsPer100;
}

function single(value: string | string[] | undefined): string | null {
  const text = (Array.isArray(value) ? value[0] : value)?.trim();
  return text ? text : null;
}

function text(value: string | null, max: number): string | null {
  if (!value || value.length > max || /[<>]/.test(value)) return null;
  return value;
}

function defaultValue(value: string | null, rule: RegExp): string | null {
  return value && rule.test(value) ? value : null;
}

function number(value: string | null, limit: number): number | null {
  if (!value || !/^-?\d{1,3}(\.\d{1,10})?$/.test(value)) return null;
  const n = Number(value);
  return Math.abs(n) <= limit ? n : null;
}

const HOSTS_MAPS = /^(www\.)?google\.[a-z.]{2,8}$|^maps\.google\.[a-z.]{2,8}$/;

function linkParams(link: string | null): Record<string, string> {
  if (!link || link.length > 2000) return {};
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return {};
  }
  if (url.protocol !== "https:" || !HOSTS_MAPS.test(url.hostname)) return {};
  const path = decodeURIComponent(url.pathname + url.hash).replace(/\+/g, " ");
  if (!/\/maps\b/.test(path) && !url.searchParams.get("cid")) return {};
  const output: Record<string, string> = {};
  const name = path.match(/\/maps\/place\/([^/@]+)/)?.[1]?.trim();
  if (name) output.name = name;
  const pin = path.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  const center = path.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
  const point = pin ?? center;
  if (point) {
    output.lat = point[1];
    output.lng = point[2];
  }
  const fid = path.match(/!1s(0x[0-9a-f]{1,16}):(0x[0-9a-f]{1,16})/i);
  if (fid) {
    output.fid = `${fid[1]}:${fid[2]}`.toLowerCase();
    output.cid = BigInt(fid[2]).toString();
  }
  const cid = url.searchParams.get("cid");
  if (cid && /^[0-9]{5,25}$/.test(cid)) output.cid = cid;
  const placeId = url.searchParams.get("query_place_id") ?? path.match(/!19s(ChIJ[A-Za-z0-9_-]{8,200})/)?.[1];
  if (placeId) output.placeId = placeId;
  return output;
}

export function cameFromLink(sp: Search): boolean {
  return Object.keys(linkParams(single(sp.link))).length > 0;
}

export function targetParams(target: Target): Record<string, string> {
  const p: Record<string, string> = {};
  if (target.mode) p.mode = target.mode;
  if (target.placeId) p.placeId = target.placeId;
  if (target.cid) p.cid = target.cid;
  if (target.featureId) p.fid = target.featureId;
  if (target.keyword) p.q = target.keyword;
  if (target.latitude !== null && target.longitude !== null) {
    p.lat = String(target.latitude);
    p.lng = String(target.longitude);
  }
  if (target.name) p.name = target.name;
  if (target.hotel) p.hotel = "1";
  if (target.limit !== null) p.limit = String(target.limit);
  return p;
}

export function readTarget(rawSearchParams: Search): Target | null {
  const fromLink = linkParams(single(rawSearchParams.link));
  const sp: Search = { ...fromLink };
  for (const [k, v] of Object.entries(rawSearchParams)) if (k !== "link" && single(v) !== null) sp[k] = v;
  if ((single(rawSearchParams.lat) || single(rawSearchParams.lng)) && !(single(rawSearchParams.lat) && single(rawSearchParams.lng))) {
    sp.lat = fromLink.lat;
    sp.lng = fromLink.lng;
  }
  const placeId = defaultValue(single(sp.placeId), /^[A-Za-z0-9_-]{8,200}$/);
  const cid = defaultValue(single(sp.cid), /^[0-9]{5,25}$/);
  const featureId = defaultValue(single(sp.fid)?.toLowerCase() ?? null, /^0x[0-9a-f]{1,16}:0x[0-9a-f]{1,16}$/);
  const keyword = text(single(sp.q), 120);
  let latitude = number(single(sp.lat), 90);
  let longitude = number(single(sp.lng), 180);
  if (latitude === null || longitude === null) latitude = longitude = null;
  const name = text(single(sp.name), 160);
  const rawMode = single(sp.mode);
  const mode = rawMode === "keyword" || rawMode === "profile" ? rawMode : null;
  const rawLimit = Number(single(sp.limit));
  const limit = Number.isInteger(rawLimit) && rawLimit >= 100 && rawLimit <= COST.reviewsLimit ? rawLimit : null;
  if (!placeId && !cid && !featureId && !keyword) return null;
  return { mode: mode, placeId, cid, featureId, keyword: keyword, latitude, longitude, name: name, hotel: single(sp.hotel) === "1", limit: limit };
}

function reviewLink(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

export function searchLink(cid: string): string {
  return `https://local.google.com/place?id=${cid}&use=srp`;
}

export async function reviewCard(target: Target | null): Promise<{ link: string; svg: string } | null> {
  if (!target?.placeId) return null;
  const link = reviewLink(target.placeId);
  const svg = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1f1e1c", light: "#ffffff" } });
  return { link, svg: svg.trim() };
}
