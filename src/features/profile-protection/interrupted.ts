import "server-only";

import { db } from "@/platform/db/db";
import { sameValue } from "@/platform/google-business/location-fields";
import type { LiveProfile } from "@/platform/google-business/location-fields-api";

import { CLAIM_MS, currentValue, isField, readJson, WORKING_CHANGE } from "./model";
import { saveKept } from "./save-kept";

const lastSignBefore = (now: Date) => new Date(now.getTime() - CLAIM_MS);

export function isInterrupted(change: { status: string; updatedAt: Date }, now: Date): boolean {
  return (WORKING_CHANGE as readonly string[]).includes(change.status) && change.updatedAt < lastSignBefore(now);
}

export async function failInterrupted(changes: { id: string } | { protectionId: string }, now: Date): Promise<void> {
  await db.profileChange.updateMany({
    where: { ...changes, status: { in: [...WORKING_CHANGE] }, updatedAt: { lt: lastSignBefore(now) } },
    data: { status: "failed", errorCode: "interrupted", errorText: null },
  });
}

export async function settleInterrupted(protectionId: string, live: LiveProfile, now: Date): Promise<void> {
  const keeping = await db.profileChange.findMany({ where: { protectionId, status: "keeping", updatedAt: { lt: lastSignBefore(now) } } });
  for (const change of keeping) {
    if (isField(change.field) && sameValue(change.field, currentValue(live, change.field), readJson(change.afterJson))) await saveKept(change, null, now);
  }
  await failInterrupted({ protectionId }, now);
}
