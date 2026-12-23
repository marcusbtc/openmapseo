import "server-only";

import { db } from "@/platform/db/db";
import type { ProtectedField } from "@/platform/google-business/location-fields";

import { copyListingField, listingChanges, type Listing, type ListingField } from "./rules";

type HeldKey = ListingField | "googleEdited";

export type WatchedListing = Listing & { held?: Partial<Record<HeldKey, string>> };

export type ProtectionView = { checkedOkAt: Date | null; recorded: ReadonlyArray<{ field: string; at: Date }> };

const GUARDED_BY: Record<ListingField, ProtectedField> = {
  title: "title",
  address: "address",
  phone: "phone",
  site: "website",
  category: "categories",
  categories: "categories",
  description: "description",
  hours: "hours",
  openStatus: "openStatus",
};

type Verdict = "alert" | "drop" | "hold";

function verdict(view: ProtectionView, field: ProtectedField | null, since: Date): Verdict {
  if (view.recorded.some((r) => r.at >= since && (field === null || r.field === field))) return "drop";
  return view.checkedOkAt && view.checkedOkAt > since ? "alert" : "hold";
}

function sinceOf(before: WatchedListing, key: HeldKey, lastRead: Date): Date {
  const held = before.held?.[key];
  const at = held ? new Date(held) : null;
  return at && !Number.isNaN(at.getTime()) ? at : lastRead;
}

export function guardListing(before: WatchedListing | null, now: Listing | null, view: ProtectionView | null, lastRead: Date | null): { compared: Listing | null; stored: WatchedListing | null } {
  if (!before || !now || !view || !lastRead) return { compared: now, stored: now };
  const compared: Listing = { ...now };
  const stored: WatchedListing = { ...now };
  const held: Partial<Record<HeldKey, string>> = {};
  for (const { field } of listingChanges(before, now)) {
    const since = sinceOf(before, field, lastRead);
    const v = verdict(view, GUARDED_BY[field], since);
    if (v === "alert") continue;
    copyListingField(compared, before, field);
    if (v === "drop") continue;
    copyListingField(stored, before, field);
    held[field] = since.toISOString();
  }
  if (now.googleEdited && !before.googleEdited) {
    const since = sinceOf(before, "googleEdited", lastRead);
    const v = verdict(view, null, since);
    if (v !== "alert") compared.googleEdited = false;
    if (v === "hold") {
      stored.googleEdited = false;
      held.googleEdited = since.toISOString();
    }
  }
  return { compared, stored: Object.keys(held).length ? { ...stored, held } : stored };
}

export async function protectionView(accountId: string, profileId: string, before: WatchedListing | null, lastRead: Date | null): Promise<ProtectionView | null> {
  if (!before || !lastRead) return null;
  const row = await db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { id: true, status: true, checkedAt: true, checkError: true } });
  if (row?.status !== "on") return null;
  const keys = Object.keys(before.held ?? {}) as HeldKey[];
  const from = keys.map((k) => sinceOf(before, k, lastRead)).reduce((a, b) => (b < a ? b : a), lastRead);
  const recorded = await db.profileChange.findMany({ where: { protectionId: row.id, detectedAt: { gte: from } }, select: { field: true, detectedAt: true } });
  return { checkedOkAt: row.checkError === null ? row.checkedAt : null, recorded: recorded.map((r) => ({ field: r.field, at: r.detectedAt })) };
}
