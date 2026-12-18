import { createHash } from "node:crypto";

import { z } from "zod";

import type { LeadBusiness } from "./types";

export const EXTENSION_LIST_MAX = 120;
export const EXTENSION_SOURCE = "extension";

const plain = (max: number) => z.string().max(max).refine((value) => !/<[a-z!/]/i.test(value));

const itemSchema = z
  .object({
    name: plain(200).refine((value) => value.trim() !== ""),
    rating: z.number().min(0).max(5).nullable(),
    reviewCount: z.number().int().min(0).max(100_000_000),
    category: plain(120),
    address: plain(300),
    phone: plain(60),
    website: plain(500),
    mapsLink: plain(800),
    cid: z.string().regex(/^\d{1,25}$/).nullable(),
    placeId: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/).nullable(),
  })
  .strict();

const bodySchema = z
  .object({
    search: plain(200).nullable(),
    items: z.array(itemSchema).min(1).max(EXTENSION_LIST_MAX),
  })
  .strict();

type ExtensionItem = z.infer<typeof itemSchema>;

export type ExtensionList = { ok: true; search: string; key: string; items: LeadBusiness[]; duplicates: number } | { ok: false; code: "body" };

function normalized(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function keysOf(item: ExtensionItem): string[] {
  const keys: string[] = [];
  if (item.cid) keys.push(`cid:${item.cid}`);
  if (item.placeId) keys.push(`place:${item.placeId}`);
  if (item.address.trim() || keys.length === 0) keys.push(`name:${normalized(item.name)}|${normalized(item.address)}`);
  return keys;
}

function httpUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function mapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /^(www\.|maps\.)?google\.[a-z.]+$/.test(url.hostname) && (url.hostname.startsWith("maps.") || url.pathname.startsWith("/maps"));
  } catch {
    return false;
  }
}

function mapsLinkOf(item: ExtensionItem): string {
  if (mapsUrl(item.mapsLink)) return item.mapsLink;
  if (item.placeId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.name.trim())}&query_place_id=${encodeURIComponent(item.placeId)}`;
  if (item.cid) return `https://www.google.com/maps?cid=${item.cid}`;
  return "";
}

function businessOf(item: ExtensionItem): LeadBusiness {
  const id = item.placeId ?? (item.cid ? `cid:${item.cid}` : `name:${normalized(item.name)}|${normalized(item.address)}`);
  return {
    id,
    name: item.name.trim(),
    category: item.category.trim(),
    address: item.address.trim(),
    phone: item.phone.trim(),
    site: httpUrl(item.website),
    rating: item.rating,
    reviewCount: item.reviewCount,
    claimed: null,
    placeId: item.placeId,
    mapsLink: mapsLinkOf(item),
  };
}

export function readExtensionList(body: unknown): ExtensionList {
  const read = bodySchema.safeParse(body);
  if (!read.success) return { ok: false, code: "body" };
  const seen = new Set<string>();
  const items: LeadBusiness[] = [];
  for (const item of read.data.items) {
    const keys = keysOf(item);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    items.push(businessOf(item));
  }
  const search = (read.data.search ?? "").trim();
  const digest = createHash("sha256")
    .update(JSON.stringify([search, items.map((item) => item.id)]))
    .digest("hex")
    .slice(0, 32);
  return { ok: true, search, key: `maps-list:${digest}`, items, duplicates: read.data.items.length - items.length };
}
