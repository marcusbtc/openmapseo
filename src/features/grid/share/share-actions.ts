"use server";

import { revalidatePath } from "next/cache";

import { canViewProfile, hasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { publicUrl } from "@/platform/config";

import { gridLinks } from "./share-links";
import { createGridShare, gridAccess, revokeGridShare } from "./share-store";

export type ShareLinkResult = { ok: true; url: string | null } | { ok: false; code: "role" | "missing" };

async function ownedGrid(gridId: unknown): Promise<{ accountId: string; gridId: string } | { ok: false; code: "role" | "missing" }> {
  const user = await requireUser();
  if (typeof gridId !== "string" || !gridId) return { ok: false, code: "missing" };
  if (!(await hasPermission("escrever"))) return { ok: false, code: "role" };
  const grid = await gridAccess(user.accountId, gridId);
  if (!grid || !(await canViewProfile(grid.profileId))) return { ok: false, code: "missing" };
  return { accountId: user.accountId, gridId };
}

export async function createGridLink(gridId: string): Promise<ShareLinkResult> {
  const owned = await ownedGrid(gridId);
  if ("ok" in owned) return owned;
  const token = await createGridShare(owned.accountId, owned.gridId);
  if (!token) return { ok: false, code: "missing" };
  revalidatePath("/app/grid");
  return { ok: true, url: gridLinks(await publicUrl(), token).page };
}

export async function revokeGridLink(gridId: string): Promise<ShareLinkResult> {
  const owned = await ownedGrid(gridId);
  if ("ok" in owned) return owned;
  if (!(await revokeGridShare(owned.accountId, owned.gridId))) return { ok: false, code: "missing" };
  revalidatePath("/app/grid");
  return { ok: true, url: null };
}
