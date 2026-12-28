import "server-only";

import { db } from "@/platform/db/db";
import { lockAccount } from "@/platform/db/lock-account";
import { MAIN_FIRST } from "@/features/businesses/main-id";
import { clearCache } from "@/platform/google-connection/cache";
import { giveAccountListToMain } from "@/features/offers/store";
import type { BusinessList, BusinessLocation } from "@/platform/google-business/locations-api";
import { choosePrimary, type ListedLocation } from "@/platform/google-business/locations-selection";
import { clearAccountStatus, storeAccountStatus } from "@/platform/google-business/account-status-store";

const NETWORK = "GOOGLE_BUSINESS" as const;
type LocationView = ListedLocation & { local: string; phone: string | null; site: string | null; placeId: string | null };

export type SavedList = { locations: LocationView[]; listedAt: Date | null; usedItems: number };

type Client = Pick<typeof db, "$executeRaw" | "googleLocation" | "googleProfile" | "connectedAccount" | "googleBusinessAccount" | "googleInvitation">;

type StoredLocation = { title: string; city: string | null; address: string | null; phone: string | null; site: string | null; category: string | null; categoriesJson: string | null; placeId: string | null; mapsLink: string | null; verified: boolean | null };

function profileData(l: StoredLocation) {
  return {
    name: l.title.slice(0, 200),
    city: l.city,
    address: l.address,
    phone: l.phone,
    site: l.site,
    category: l.category,
    ...(l.categoriesJson === null ? {} : { categoriesJson: l.categoriesJson }),
    placeId: l.placeId,
    mapsLink: l.mapsLink,
    claimed: l.verified,
  };
}

async function followCategories(tx: Client, accountId: string, locations: readonly BusinessLocation[]): Promise<void> {
  const listed = new Map(locations.map((l) => [l.id, l]));
  const profiles = await tx.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, select: { id: true, googleLocation: true, category: true, categoriesJson: true, updatedAt: true } });
  for (const p of profiles) {
    const l = listed.get(p.googleLocation ?? "");
    if (!l?.category) continue;
    const categoriesJson = JSON.stringify(l.additionalCategories);
    if (p.category === l.category && p.categoriesJson === categoriesJson) continue;
    await tx.googleProfile.update({ where: { id: p.id }, data: { category: l.category, categoriesJson, updatedAt: p.updatedAt } });
  }
}

async function alignConnection(tx: Client, accountId: string): Promise<void> {
  const target = await tx.googleProfile.findFirst({ where: { accountId, active: true, googleLocation: { not: null } }, orderBy: MAIN_FIRST });
  if (!target?.googleLocation) return;
  const con = await tx.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { externalAccountId: true } });
  if (con && con.externalAccountId !== target.googleLocation)
    await tx.connectedAccount.update({ where: { accountId_network: { accountId, network: NETWORK } }, data: { externalAccountId: target.googleLocation, displayName: target.name.slice(0, 200) } });
}

async function adjustPrimary(tx: Client, accountId: string): Promise<void> {
  const activeItems = await tx.googleProfile.findMany({ where: { accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, favorite: true } });
  const principal = choosePrimary(activeItems);
  await tx.googleProfile.updateMany({ where: { accountId, NOT: { id: principal ?? "" }, favorite: true }, data: { favorite: false } });
  if (principal) await tx.googleProfile.updateMany({ where: { accountId, id: principal, favorite: false }, data: { favorite: true } });
}

export async function storeList(accountId: string, list: BusinessList, now = new Date()): Promise<void> {
  const googleIds = new Set(list.accounts.flatMap((c) => c.locations.map((l) => `${l.account}|${l.location}`)));
  const sharedIds = new Set(list.accounts.flatMap((c) => c.sharedLocations.map((l) => `${c.id}|${l}`)));
  const accountsWithError = new Set(list.accounts.filter((c) => c.error).map((c) => c.id));
  await giveAccountListToMain(accountId);
  await db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const existingItems = await tx.googleLocation.findMany({ where: { accountId }, select: { id: true, googleAccount: true, location: true, selected: true } });
    const byKey = new Map(existingItems.map((e) => [`${e.googleAccount}|${e.location}`, e.id]));
    for (const c of list.accounts) {
      for (const l of c.locations) {
        const data = {
          accountName: c.name.slice(0, 200),
          accountType: c.type,
          title: l.title.slice(0, 200),
          address: l.address,
          city: l.city,
          phone: l.phone,
          site: l.site,
          category: l.category,
          categoriesJson: JSON.stringify(l.additionalCategories),
          placeId: l.placeId,
          mapsLink: l.mapsLink,
          verified: l.verified,
          closed: l.closed,
        };
        const id = byKey.get(`${c.id}|${l.location}`);
        if (id) await tx.googleLocation.update({ where: { id }, data });
        else await tx.googleLocation.create({ data: { accountId, googleAccount: c.id, location: l.location, ...data } });
      }
    }
    const kept = (e: { googleAccount: string; location: string; selected: boolean }) => {
      const key = `${e.googleAccount}|${e.location}`;
      return googleIds.has(key) || accountsWithError.has(e.googleAccount) || (e.selected && sharedIds.has(key));
    };
    const disappeared = existingItems.filter((e) => !kept(e));
    for (const e of disappeared) {
      await tx.googleProfile.updateMany({ where: { accountId, googleLocation: `${e.googleAccount}/${e.location}` }, data: { active: false, favorite: false } });
      await tx.googleLocation.delete({ where: { id: e.id } });
    }
    if (disappeared.length > 0) await adjustPrimary(tx, accountId);
    await followCategories(tx, accountId, list.accounts.flatMap((c) => c.locations));
    await alignConnection(tx, accountId);
    await storeAccountStatus(tx, accountId, list, now);
    await tx.connectedAccount.updateMany({ where: { accountId, network: NETWORK }, data: { locationsListedAt: now } });
  });
  clearCache(`${accountId}:${NETWORK}:`);
}

export async function readList(accountId: string): Promise<SavedList> {
  const [rows, con] = await Promise.all([
    db.googleLocation.findMany({ where: { accountId } }),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { locationsListedAt: true } }),
  ]);
  const locations = rows.map((l): LocationView => ({
    id: l.id,
    googleAccount: l.googleAccount,
    accountName: l.accountName,
    accountType: l.accountType,
    local: l.location,
    title: l.title,
    address: l.address,
    city: l.city,
    phone: l.phone,
    site: l.site,
    placeId: l.placeId,
    category: l.category,
    verified: l.verified,
    closed: l.closed,
    selected: l.selected,
  }));
  return { locations, listedAt: con?.locationsListedAt ?? null, usedItems: locations.filter((l) => l.selected).length };
}

export async function locationsSummary(accountId: string): Promise<{ total: number; usedItems: number }> {
  const [total, usedItems] = await Promise.all([db.googleLocation.count({ where: { accountId } }), db.googleLocation.count({ where: { accountId, selected: true } })]);
  return { total, usedItems };
}

export type SelectionResult = { ok: true; usedItems: number } | { ok: false; code: "sem_conexao" };

export async function saveSelection(accountId: string, ids: readonly string[]): Promise<SelectionResult> {
  const con = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { id: true } });
  if (!con) return { ok: false, code: "sem_conexao" };
  await giveAccountListToMain(accountId);
  const requests = new Set(ids);
  const usedItems = await db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const locations = await tx.googleLocation.findMany({ where: { accountId } });
    const chosenItems = locations.filter((l) => requests.has(l.id));
    const profiles = await tx.googleProfile.findMany({ where: { accountId, googleLocation: { not: null } } });
    const byLocation = new Map(profiles.map((p) => [p.googleLocation, p]));
    for (const l of locations) {
      const marked = requests.has(l.id);
      if (l.selected !== marked) await tx.googleLocation.update({ where: { id: l.id }, data: { selected: marked } });
      const complete = `${l.googleAccount}/${l.location}`;
      const profile = byLocation.get(complete);
      if (marked && !profile) {
        await tx.googleProfile.create({ data: { accountId, ...profileData(l), source: "google_empresa", googleLocation: complete, favorite: false, active: true } });
      } else if (marked && profile && !profile.active) {
        await tx.googleProfile.update({ where: { id: profile.id }, data: { ...profileData(l), active: true } });
      } else if (!marked && profile?.active) {
        await tx.googleProfile.update({ where: { id: profile.id }, data: { active: false, favorite: false } });
      }
    }
    await adjustPrimary(tx, accountId);
    await alignConnection(tx, accountId);
    return chosenItems.length;
  });
  clearCache(`${accountId}:${NETWORK}:`);
  return { ok: true, usedItems };
}

export async function setPrimary(accountId: string, profileId: string): Promise<{ ok: boolean }> {
  await giveAccountListToMain(accountId);
  const chosen = await db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const target = await tx.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true } });
    if (!target) return false;
    await tx.googleProfile.updateMany({ where: { accountId, favorite: true, NOT: { id: target.id } }, data: { favorite: false } });
    await tx.googleProfile.update({ where: { id: target.id }, data: { favorite: true } });
    await alignConnection(tx, accountId);
    return true;
  });
  if (!chosen) return { ok: false };
  clearCache(`${accountId}:${NETWORK}:`);
  return { ok: true };
}

export async function clearLocations(accountId: string): Promise<void> {
  await giveAccountListToMain(accountId);
  await db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    await tx.googleProfile.updateMany({ where: { accountId, googleLocation: { not: null } }, data: { active: false, favorite: false } });
    await tx.googleLocation.deleteMany({ where: { accountId } });
    await clearAccountStatus(tx, accountId);
    await adjustPrimary(tx, accountId);
  });
}
