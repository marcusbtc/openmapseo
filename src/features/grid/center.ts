import type { Center } from "./model";

export const POSITION_SOURCES = ["exact", "address", "city"] as const;

export type PositionSource = (typeof POSITION_SOURCES)[number];

export type ProfilePosition = Center & { source: PositionSource };

export type PositionProfile = {
  id: string;
  accountId: string;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  positionSource: string | null;
};

export type AddressAnswer = { status: "found"; center: Center } | { status: "empty" } | { status: "failed" };

export type CenterDeps = {
  readingCenter: (accountId: string, profileId: string) => Promise<Center | null>;
  addressLookup: (address: string) => Promise<AddressAnswer>;
  cityCenter: (city: string) => Promise<Center | null>;
  save: (profileId: string, position: ProfilePosition) => Promise<void>;
};

function inRange(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export function storedPosition(profile: Pick<PositionProfile, "latitude" | "longitude" | "positionSource">): ProfilePosition | null {
  const source = POSITION_SOURCES.find((known) => known === profile.positionSource);
  if (!source || profile.latitude === null || profile.longitude === null || !inRange(profile.latitude, profile.longitude)) return null;
  return { latitude: profile.latitude, longitude: profile.longitude, source };
}

async function keep(profileId: string, position: ProfilePosition, deps: Pick<CenterDeps, "save">): Promise<ProfilePosition> {
  try {
    await deps.save(profileId, position);
  } catch {}
  return position;
}

export async function profileCenter(profile: PositionProfile, deps: CenterDeps): Promise<ProfilePosition | null> {
  const stored = storedPosition(profile);
  if (stored) return stored;

  const reading = await deps.readingCenter(profile.accountId, profile.id).catch(() => null);
  if (reading && inRange(reading.latitude, reading.longitude)) {
    return keep(profile.id, { latitude: reading.latitude, longitude: reading.longitude, source: "exact" }, deps);
  }

  const address = profile.address?.trim() ?? "";
  let addressFailed = false;
  if (address) {
    const answer = await deps.addressLookup(address).catch((): AddressAnswer => ({ status: "failed" }));
    if (answer.status === "found") return keep(profile.id, { ...answer.center, source: "address" }, deps);
    addressFailed = answer.status === "failed";
  }

  const city = profile.city?.trim() ?? "";
  if (!city) return null;
  const center = await deps.cityCenter(city).catch(() => null);
  if (!center) return null;
  const position: ProfilePosition = { ...center, source: "city" };
  return addressFailed ? position : keep(profile.id, position, deps);
}

export async function keepExactCenter(profileId: string, center: Center, deps: Pick<CenterDeps, "save">): Promise<void> {
  if (!inRange(center.latitude, center.longitude)) return;
  await keep(profileId, { latitude: center.latitude, longitude: center.longitude, source: "exact" }, deps);
}
