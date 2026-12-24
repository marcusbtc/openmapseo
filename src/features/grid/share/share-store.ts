import "server-only";

import { db } from "@/platform/db/db";

import { createShare, resolveShare, revokeShare, type ShareRepo } from "./share-links";
import { rowView, type GridReadingView } from "../store";

const REAL = "real";

const repo: ShareRepo = {
  async tokenOf(accountId, gridId) {
    const row = await db.gridReading.findFirst({ where: { id: gridId, accountId, source: REAL }, select: { shareToken: true } });
    return row ? { token: row.shareToken } : null;
  },
  async store(accountId, gridId, token) {
    await db.gridReading.updateMany({ where: { id: gridId, accountId, source: REAL }, data: { shareToken: token } });
  },
  async gridIdOf(token) {
    const row = await db.gridReading.findFirst({ where: { shareToken: token, source: REAL }, select: { id: true } });
    return row?.id ?? null;
  },
};

export type SharedGrid = { accountId: string; profileId: string; business: string; reading: GridReadingView; token: string | null };

async function load(gridId: string, accountId?: string): Promise<SharedGrid | null> {
  const row = await db.gridReading.findFirst({ where: { id: gridId, source: REAL, ...(accountId ? { accountId } : {}) } });
  const reading = row ? rowView(row) : null;
  if (!row || !reading) return null;
  const profile = await db.googleProfile.findFirst({ where: { id: row.profileId, accountId: row.accountId }, select: { name: true } });
  if (!profile) return null;
  return { accountId: row.accountId, profileId: row.profileId, business: profile.name, reading, token: row.shareToken };
}

export async function gridByToken(token: unknown): Promise<SharedGrid | null> {
  const gridId = await resolveShare(repo, token);
  return gridId ? load(gridId) : null;
}

export async function accountGrid(accountId: string, gridId: string): Promise<SharedGrid | null> {
  return load(gridId, accountId);
}

export async function gridAccess(accountId: string, gridId: string): Promise<{ profileId: string; token: string | null } | null> {
  const row = await db.gridReading.findFirst({ where: { id: gridId, accountId, source: REAL }, select: { profileId: true, shareToken: true } });
  return row ? { profileId: row.profileId, token: row.shareToken } : null;
}

export async function createGridShare(accountId: string, gridId: string): Promise<string | null> {
  return createShare(repo, accountId, gridId);
}

export async function revokeGridShare(accountId: string, gridId: string): Promise<boolean> {
  return revokeShare(repo, accountId, gridId);
}
