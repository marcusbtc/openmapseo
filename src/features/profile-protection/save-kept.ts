import "server-only";

import { db } from "@/platform/db/db";

import { LOCK_PROTECTION_ROW, readApproved, readJson } from "./model";

export async function saveKept(change: { id: string; protectionId: string; field: string; afterJson: string }, by: "owner" | "api" | null, now: Date): Promise<void> {
  await db.$transaction(async (tx) => {
    const [protection] = await tx.profileProtection.updateManyAndReturn({ where: { id: change.protectionId }, data: LOCK_PROTECTION_ROW });
    if (!protection) return;
    const kept = await tx.profileChange.updateMany({ where: { id: change.id, status: "keeping" }, data: { status: "kept", resolvedAt: now, resolvedBy: by, errorCode: null, errorText: null } });
    if (kept.count !== 1) return;
    const approved = { ...readApproved(protection.approvedJson), [change.field]: readJson(change.afterJson) };
    await tx.profileProtection.update({ where: { id: protection.id }, data: { approvedJson: JSON.stringify(approved), approvedAt: now } });
  });
}
