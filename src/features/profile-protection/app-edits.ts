import "server-only";

import { db } from "@/platform/db/db";
import type { FieldValues, ProtectedField } from "@/platform/google-business/location-fields";

import { OPEN_CHANGE, readApproved } from "./model";

export async function approveAppEdit(accountId: string, profileId: string, values: FieldValues, now: Date): Promise<boolean> {
  const fields = Object.keys(values) as ProtectedField[];
  if (!fields.length) return false;
  return db.$transaction(async (tx) => {
    const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
    if (!row) return false;
    const approved = { ...readApproved(row.approvedJson), ...values };
    await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify(approved), approvedAt: now } });
    await tx.profileChange.updateMany({ where: { protectionId: row.id, field: { in: fields }, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
    return true;
  });
}

export async function protectedProfileIds(accountId: string, profileIds: readonly string[]): Promise<Set<string>> {
  if (!profileIds.length) return new Set();
  const rows = await db.profileProtection.findMany({ where: { accountId, profileId: { in: [...profileIds] }, status: "on" }, select: { profileId: true } });
  return new Set(rows.map((r) => r.profileId));
}
