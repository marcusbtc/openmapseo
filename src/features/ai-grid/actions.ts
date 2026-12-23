"use server";

import { revalidatePath } from "next/cache";

import { setAiScheduleGrid } from "@/features/ai-overview/schedule-store";
import { businessForAction } from "@/features/businesses/scoped-business";

import { readScheduleGrid } from "./model";
import { runAccountAiGrid, type AccountAiGridResult } from "./store";

const PATH = "/app/ai-overview/grid";

export type RunAiGridRequest = { profileId: string; prompt: string; engines: string[]; size: number; spacing: number; country: string; key: string; confirmedCost: number; center?: { latitude: number; longitude: number } | null };

export async function runAiGridAction(request: RunAiGridRequest): Promise<AccountAiGridResult> {
  const { accountId, business } = await businessForAction(request?.profileId);
  const result = await runAccountAiGrid(
    accountId,
    {
      prompt: String(request?.prompt ?? ""),
      engines: Array.isArray(request?.engines) ? request.engines.map(String) : [],
      size: Number(request?.size),
      spacing: Number(request?.spacing),
      country: String(request?.country ?? ""),
      center: request?.center ?? null,
      key: String(request?.key ?? ""),
      confirmedCost: Number(request?.confirmedCost),
    },
    business.id,
  );
  if (result.ok) revalidatePath(PATH);
  return result;
}

export type ScheduleGridResult = { ok: true } | { ok: false; code: "no_profile" | "no_schedule" | "invalid" };

export async function scheduleAiGridAction(profileId: string, grid: { prompt: string; engines: string[]; size: number; spacing: number } | null): Promise<ScheduleGridResult> {
  const { accountId, business } = await businessForAction(profileId);
  const read = readScheduleGrid(grid);
  if (read === "invalid") return { ok: false, code: "invalid" };
  const saved = await setAiScheduleGrid(accountId, business.id, read);
  if (!saved) return { ok: false, code: "no_schedule" };
  revalidatePath(PATH);
  revalidatePath("/app/ai-overview");
  return { ok: true };
}
