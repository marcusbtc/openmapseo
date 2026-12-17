import type { Center } from "@/features/grid/model";

function validCenter(latitude: number, longitude: number): Center | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export function coordinatesFromMapsLink(link: string | null | undefined): Center | null {
  if (!link) return null;
  const place = link.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (place) return validCenter(Number(place[1]), Number(place[2]));
  const viewport = link.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (viewport) return validCenter(Number(viewport[1]), Number(viewport[2]));
  return null;
}
