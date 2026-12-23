"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";

import { addCustomDirectory, recheckListing, removeCustomDirectory, updateListing, type Recheck, type TrackerRow } from "./store";

async function writer(profileId: unknown) {
  try {
    return await businessForAction(profileId);
  } catch {
    return null;
  }
}

export async function updateListingAction(profileId: string, directory: string, input: { status?: string; listingUrl?: string | null; notes?: string }): Promise<{ ok: true; row: TrackerRow } | { ok: false; code: string }> {
  const target = await writer(profileId);
  if (!target) return { ok: false, code: "role" };
  const done = await updateListing(target.accountId, target.business.id, String(directory).slice(0, 64), input);
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}

export async function addDirectoryAction(profileId: string, input: { name: string; url: string }): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const target = await writer(profileId);
  if (!target) return { ok: false, code: "role" };
  const done = await addCustomDirectory(target.accountId, target.business.id, input);
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}

export async function removeDirectoryAction(profileId: string, directory: string): Promise<{ ok: boolean }> {
  const target = await writer(profileId);
  if (!target) return { ok: false };
  const removed = await removeCustomDirectory(target.accountId, target.business.id, String(directory).slice(0, 64));
  if (removed) revalidatePath("/app/citations/build");
  return { ok: removed };
}

export async function recheckListingAction(profileId: string, directory: string): Promise<{ ok: true; recheck: Recheck } | { ok: false; code: string }> {
  const target = await writer(profileId);
  if (!target) return { ok: false, code: "role" };
  const done = await recheckListing(target.accountId, target.business.id, String(directory).slice(0, 64));
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}
