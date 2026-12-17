import { distance, offset, type Center } from "./lattice";

export const CENTER_REACH_KM = 50;

const SAME_SPOT_METERS = 1;

function onGlobe(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export function readCenterInput(raw: unknown): Center | null | "invalid" {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return "invalid";
  const { latitude, longitude } = raw as Record<string, unknown>;
  if (!onGlobe(latitude, longitude)) return "invalid";
  return { latitude: latitude as number, longitude: longitude as number };
}

export function centerDistanceKm(a: Center, b: Center): number {
  return distance(a.latitude, a.longitude, b.latitude, b.longitude) / 1000;
}

export function withinReach(business: Center, center: Center): boolean {
  return centerDistanceKm(business, center) <= CENTER_REACH_KM;
}

export function movedCenter(business: Center, center: Center | null): Center | null {
  if (!center) return null;
  return centerDistanceKm(business, center) * 1000 < SAME_SPOT_METERS ? null : center;
}

export function shiftCenter(center: Center, northMeters: number, eastMeters: number): Center {
  return offset(center, northMeters, eastMeters);
}

export function parseCoordinates(text: string): Center | null {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return onGlobe(latitude, longitude) ? { latitude, longitude } : null;
}

export function storedGridCenter(row: { centerLatitude: number | null; centerLongitude: number | null }): Center | null {
  const center = readCenterInput(row.centerLatitude === null || row.centerLongitude === null ? null : { latitude: row.centerLatitude, longitude: row.centerLongitude });
  return center === "invalid" ? null : center;
}
