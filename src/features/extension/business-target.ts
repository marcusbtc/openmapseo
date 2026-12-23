import "server-only";

import { db } from "@/platform/db/db";

import { readTarget, type Target } from "./target";

type Search = Record<string, string | string[] | undefined>;
export type ScreenTarget = { target: Target | null; own: boolean };

function degrees(value: number | null): string | undefined {
  return value === null ? undefined : value.toFixed(7);
}

export async function screenTarget(sp: Search, businessId: string | null): Promise<ScreenTarget> {
  const asked = readTarget(sp);
  if (asked || sp.link || !businessId) return { target: asked, own: false };
  const place = await db.googleProfile.findUnique({ where: { id: businessId }, select: { name: true, placeId: true, cid: true, latitude: true, longitude: true } });
  if (!place) return { target: null, own: false };
  const target = readTarget({ name: place.name, placeId: place.placeId ?? undefined, cid: place.cid ?? undefined, lat: degrees(place.latitude), lng: degrees(place.longitude), hotel: sp.hotel, limit: sp.limit });
  return { target, own: target !== null };
}
