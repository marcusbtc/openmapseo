import "server-only";

import { prisma } from "@/platform/db/prisma";

import type { ReplayScope, ReplayStore, Reservation } from "./idempotency";

const STALE_RESERVATION_MS = 10 * 60_000;
const KEPT_MS = 30 * 24 * 3600_000;

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "P2002");
}

const where = (scope: ReplayScope) => ({ accountId_action_key: { accountId: scope.accountId, action: scope.action, key: scope.key } });

async function reserve(scope: ReplayScope, retried = false): Promise<Reservation> {
  try {
    await prisma.apiIdempotency.create({ data: { accountId: scope.accountId, action: scope.action, key: scope.key } });
    return { state: "reserved" };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
  const row = await prisma.apiIdempotency.findUnique({ where: where(scope) });
  if (!row) return retried ? { state: "running" } : reserve(scope, true);
  if (row.resultJson !== null) return { state: "done", result: JSON.parse(row.resultJson) as unknown };
  if (retried || Date.now() - row.createdAt.getTime() < STALE_RESERVATION_MS) return { state: "running" };
  await prisma.apiIdempotency.deleteMany({ where: { id: row.id, resultJson: null } });
  return reserve(scope, true);
}

export const databaseReplayStore: ReplayStore = {
  reserve: (scope) => reserve(scope),
  async complete(scope, result) {
    await prisma.apiIdempotency.update({ where: where(scope), data: { resultJson: JSON.stringify(result) } });
    await prisma.apiIdempotency.deleteMany({ where: { accountId: scope.accountId, createdAt: { lt: new Date(Date.now() - KEPT_MS) } } });
  },
  async release(scope) {
    await prisma.apiIdempotency.deleteMany({ where: { accountId: scope.accountId, action: scope.action, key: scope.key, resultJson: null } });
  },
};
