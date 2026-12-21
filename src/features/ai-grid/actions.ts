"use server";

import { revalidatePath } from "next/cache";

import { setAiScheduleGrid } from "@/features/ai-overview/schedule-store";
import { requirePermission, requirePrimaryClient } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

import { readScheduleGrid } from "./model";
import { runAccountAiGrid, type AccountAiGridResult } from "./store";

const PATH = "/app/ai-overview/grid";

export type RunAiGridRequest = { prompt: string; engines: string[]; size: number; spacing: number; country: string; key: string; confirmedCost: number; center?: { latitude: number; longitude: number } | null };

export async function runAiGridAction(request: RunAiGridRequest): Promise<AccountAiGridResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const result = await runAccountAiGrid(user.accountId, {
    prompt: String(request?.prompt ?? ""),
    engines: Array.isArray(request?.engines) ? request.engines.map(String) : [],
    size: Number(request?.size),
    spacing: Number(request?.spacing),
    country: String(request?.country ?? ""),
    center: request?.center ?? null,
    key: String(request?.key ?? ""),
    confirmedCost: Number(request?.confirmedCost),
  });
  if (result.ok) revalidatePath(PATH);
  return result;
}

export type ScheduleGridResult = { ok: true } | { ok: false; code: "no_profile" | "no_schedule" | "invalid" };

export async function scheduleAiGridAction(grid: { prompt: string; engines: string[]; size: number; spacing: number } | null): Promise<ScheduleGridResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const profile = await db.googleProfile.findFirst({ where: { accountId: user.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true } });
  if (!profile) return { ok: false, code: "no_profile" };
  const read = readScheduleGrid(grid);
  if (read === "invalid") return { ok: false, code: "invalid" };
  const saved = await setAiScheduleGrid(user.accountId, profile.id, read);
  if (!saved) return { ok: false, code: "no_schedule" };
  revalidatePath(PATH);
  revalidatePath("/app/ai-overview");
  return { ok: true };
}
