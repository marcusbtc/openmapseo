import "server-only";

import { db } from "@/platform/db/db";

import { NETWORK } from "./deps";

export type ManagedProfile = { id: string; name: string; city: string | null; googleLocation: string };

export async function googleReady(accountId: string): Promise<boolean> {
  const row = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  return Boolean(row?.validatedAt);
}

export async function managedProfiles(accountId: string): Promise<ManagedProfile[]> {
  const rows = await db.googleProfile.findMany({
    where: { accountId, active: true, googleLocation: { not: null } },
    orderBy: [{ favorite: "desc" }, { createdAt: "asc" }],
    select: { id: true, name: true, city: true, googleLocation: true },
  });
  return rows.filter((r): r is ManagedProfile => typeof r.googleLocation === "string");
}

export async function managedProfile(accountId: string, profileId: string): Promise<ManagedProfile | null> {
  const row = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true, googleLocation: { not: null } }, select: { id: true, name: true, city: true, googleLocation: true } });
  return row?.googleLocation ? (row as ManagedProfile) : null;
}
