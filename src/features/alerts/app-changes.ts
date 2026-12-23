import "server-only";

import { db } from "@/platform/db/db";

import { readListing } from "./google";
import type { Alert, Listing, ListingField } from "./rules";

export async function rememberAppEdit(accountId: string, profileId: string, location: unknown, fields: readonly ListingField[]): Promise<boolean> {
  if (!fields.length) return false;
  const row = await db.profileWatch.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { id: true, profileCardJson: true } });
  if (!row) return false;
  let stored: Listing | null;
  try {
    stored = JSON.parse(row.profileCardJson) as Listing | null;
  } catch {
    stored = null;
  }
  if (!stored) return false;
  const saved = readListing(location);
  const next: Listing = { ...stored };
  for (const field of fields) Object.assign(next, { [field]: saved[field] });
  await db.profileWatch.update({ where: { id: row.id }, data: { profileCardJson: JSON.stringify(next) } });
  return true;
}

export function withoutProtectedListing(alerts: readonly Alert[], protectedProfile: boolean): Alert[] {
  return protectedProfile ? alerts.filter((a) => a.kind !== "ficha") : [...alerts];
}

const EDIT_TO_LOCATION: Record<string, { key: string; fields: ListingField[]; wrap?: (v: unknown) => unknown }> = {
  title: { key: "title", fields: ["title"] },
  phone: { key: "phoneNumbers", fields: ["phone"] },
  website: { key: "websiteUri", fields: ["site"] },
  categories: { key: "categories", fields: ["category", "categories"] },
  description: { key: "profile", fields: ["description"], wrap: (v) => ({ description: v }) },
  address: { key: "storefrontAddress", fields: ["address"] },
};

export function editedLocation(written: ReadonlyArray<{ field: string; after: unknown }>): { location: Record<string, unknown>; fields: ListingField[] } {
  const location: Record<string, unknown> = {};
  const fields: ListingField[] = [];
  for (const d of written) {
    const map = EDIT_TO_LOCATION[d.field];
    if (!map) continue;
    location[map.key] = map.wrap ? map.wrap(d.after) : d.after;
    fields.push(...map.fields);
  }
  return { location, fields };
}
