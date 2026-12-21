import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { db } from "@/platform/db/db";

const PREFIX = "omf_";
const VISIBLE = PREFIX.length + 6;
const TOKEN = /^omf_[A-Za-z0-9_-]{30,80}$/;
const LAST_USED_RESOLUTION_MS = 60_000;

export function hashFeedToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type FeedStatus = { active: { prefix: string; createdAt: Date; lastUsedAt: Date | null } | null };

export async function feedStatus(accountId: string): Promise<FeedStatus> {
  const row = await db.dataFeedToken.findFirst({ where: { accountId, revokedAt: null }, orderBy: { createdAt: "desc" } });
  return { active: row ? { prefix: row.prefix, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt } : null };
}

export async function createFeedToken(accountId: string): Promise<{ token: string; prefix: string; rotated: boolean }> {
  const token = `${PREFIX}${randomBytes(32).toString("base64url")}`;
  const prefix = token.slice(0, VISIBLE);
  const rotated = await db.$transaction(async (tx) => {
    const { count } = await tx.dataFeedToken.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.dataFeedToken.create({ data: { accountId, prefix, hash: hashFeedToken(token) } });
    return count > 0;
  });
  return { token, prefix, rotated };
}

export async function revokeFeedToken(accountId: string): Promise<boolean> {
  const { count } = await db.dataFeedToken.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: new Date() } });
  return count > 0;
}

export async function feedAccount(token: string | null | undefined): Promise<{ accountId: string; tokenId: string } | null> {
  if (!token || !TOKEN.test(token)) return null;
  const row = await db.dataFeedToken.findUnique({ where: { hash: hashFeedToken(token) } });
  if (!row || row.revokedAt) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
    void db.dataFeedToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return { accountId: row.accountId, tokenId: row.id };
}
