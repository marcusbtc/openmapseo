import "server-only";

import { db } from "@/platform/db/db";
import { sameValue, type FieldValues, type ProtectedField } from "@/platform/google-business/location-fields";

import { LOCK_PROTECTION_ROW, OPEN_CHANGE, readApproved } from "./model";

const fieldsOf = (values: FieldValues) => Object.keys(values) as ProtectedField[];

export async function approveAppEdit(accountId: string, profileId: string, values: FieldValues, now: Date): Promise<FieldValues | null> {
  if (!fieldsOf(values).length) return null;
  return db.$transaction(async (tx) => {
    const [row] = await tx.profileProtection.updateManyAndReturn({ where: { accountId, profileId }, data: LOCK_PROTECTION_ROW });
    if (!row) return null;
    const approved = readApproved(row.approvedJson);
    const previous: FieldValues = Object.fromEntries(fieldsOf(values).map((f) => [f, approved[f] ?? null]));
    await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify({ ...approved, ...values }), approvedAt: now } });
    return previous;
  });
}

export async function undoAppEdit(accountId: string, profileId: string, wrote: FieldValues, previous: FieldValues): Promise<void> {
  await db.$transaction(async (tx) => {
    const [row] = await tx.profileProtection.updateManyAndReturn({ where: { accountId, profileId }, data: LOCK_PROTECTION_ROW });
    if (!row) return;
    const approved = readApproved(row.approvedJson);
    const back = fieldsOf(wrote).filter((f) => sameValue(f, approved[f] ?? null, wrote[f] ?? null));
    if (!back.length) return;
    for (const f of back) approved[f] = previous[f] ?? null;
    await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify(approved) } });
  });
}

export async function closeAppEditChanges(accountId: string, profileId: string, fields: readonly ProtectedField[], now: Date): Promise<void> {
  if (!fields.length) return;
  const row = await db.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { id: true } });
  if (!row) return;
  await db.profileChange.updateMany({ where: { protectionId: row.id, field: { in: [...fields] }, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
}
