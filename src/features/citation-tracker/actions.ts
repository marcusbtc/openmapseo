"use server";

import { revalidatePath } from "next/cache";

import { requirePermission, requirePrimaryClient } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

import { addCustomDirectory, recheckListing, removeCustomDirectory, updateListing, type Recheck, type TrackerRow } from "./store";

async function writer(): Promise<string | null> {
  try {
    const user = await requireUser();
    await requirePermission("escrever");
    await requirePrimaryClient();
    return user.accountId;
  } catch {
    return null;
  }
}

export async function updateListingAction(directory: string, input: { status?: string; listingUrl?: string | null; notes?: string }): Promise<{ ok: true; row: TrackerRow } | { ok: false; code: string }> {
  const accountId = await writer();
  if (!accountId) return { ok: false, code: "role" };
  const done = await updateListing(accountId, undefined, String(directory).slice(0, 64), input);
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}

export async function addDirectoryAction(input: { name: string; url: string }): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const accountId = await writer();
  if (!accountId) return { ok: false, code: "role" };
  const done = await addCustomDirectory(accountId, undefined, input);
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}

export async function removeDirectoryAction(directory: string): Promise<{ ok: boolean }> {
  const accountId = await writer();
  if (!accountId) return { ok: false };
  const removed = await removeCustomDirectory(accountId, undefined, String(directory).slice(0, 64));
  if (removed) revalidatePath("/app/citations/build");
  return { ok: removed };
}

export async function recheckListingAction(directory: string): Promise<{ ok: true; recheck: Recheck } | { ok: false; code: string }> {
  const accountId = await writer();
  if (!accountId) return { ok: false, code: "role" };
  const done = await recheckListing(accountId, undefined, String(directory).slice(0, 64));
  if (done.ok) revalidatePath("/app/citations/build");
  return done;
}
