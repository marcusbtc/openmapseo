import "server-only";

import { createHash, randomBytes } from "node:crypto";

import type { AccountApiKey as AccountKey, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/platform/db/prisma";

import { offeredScopes } from "@/platform/auth/agents/account-scopes";

const ACCOUNT_KEY_PREFIX = "oms_";
export const MAX_ACTIVE_KEYS = 10;
const VISIBLE_PREFIX_LENGTH = ACCOUNT_KEY_PREFIX.length + 6;
const LAST_USED_RESOLUTION_MS = 60_000;
const BEARER_KEY = /^Bearer\s+((?:oms|cen)_[A-Za-z0-9_-]{20,100})\s*$/;

function hashAccountKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function generateAccountKey(): { key: string; prefix: string; hash: string } {
  const key = `${ACCOUNT_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { key, prefix: key.slice(0, VISIBLE_PREFIX_LENGTH), hash: hashAccountKey(key) };
}

function recordUse(key: AccountKey) {
  if (key.lastUsedAt && Date.now() - key.lastUsedAt.getTime() <= LAST_USED_RESOLUTION_MS) return;
  key.lastUsedAt = new Date();
  void prisma.accountApiKey.update({ where: { id: key.id }, data: { lastUsedAt: key.lastUsedAt } }).catch(() => {});
}

export type CreatedKey = { ok: true; key: string; prefix: string } | { ok: false; code: "name" | "scopes" | "max" };

export async function createAccountKey(accountId: string, userId: string, rawName: unknown, rawScopes: unknown[]): Promise<CreatedKey> {
  const name = String(rawName ?? "").trim().slice(0, 60);
  if (name.length < 2) return { ok: false, code: "name" };
  const scopes = offeredScopes().filter((scope) => rawScopes.includes(scope));
  if (scopes.length === 0) return { ok: false, code: "scopes" };
  if ((await listActiveKeys(accountId)).length >= MAX_ACTIVE_KEYS) return { ok: false, code: "max" };
  const { key, prefix, hash } = generateAccountKey();
  await prisma.accountApiKey.create({ data: { accountId, name, prefix, hash, scopes, createdById: userId } });
  return { ok: true, key, prefix };
}

export async function revokeAccountKey(accountId: string, keyId: string): Promise<boolean> {
  const { count } = await prisma.accountApiKey.updateMany({
    where: { id: String(keyId).slice(0, 64), accountId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count > 0;
}

export async function revokeKeysOfPerson(tx: Prisma.TransactionClient, accountId: string, userId: string): Promise<void> {
  await tx.accountApiKey.updateMany({ where: { accountId, createdById: userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function listActiveKeys(accountId: string) {
  const [keys, people] = await Promise.all([
    prisma.accountApiKey.findMany({
      where: { accountId, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true, createdById: true },
    }),
    prisma.user.findMany({ where: { accountId }, select: { id: true } }),
  ]);
  const present = new Set(people.map((person) => person.id));
  return keys.filter((key) => !key.createdById || present.has(key.createdById));
}

export async function accountKeyFromHeader(authorization: string | null): Promise<AccountKey | null> {
  const match = authorization?.match(BEARER_KEY);
  if (!match) return null;
  const key = await prisma.accountApiKey.findUnique({ where: { hash: hashAccountKey(match[1]!) } });
  if (!key || key.revokedAt) return null;
  recordUse(key);
  return key;
}
