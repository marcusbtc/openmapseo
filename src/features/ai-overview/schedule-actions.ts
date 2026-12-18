"use server";

import { revalidatePath } from "next/cache";

import { requirePermission, requirePrimaryClient } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

import { readAiScheduleInput, type AiScheduleError } from "./schedule-model";
import { deleteAiSchedule, runAiScheduleNow, saveAiSchedule, setAiScheduleActive } from "./schedule-store";

export type ScheduleActionResult = { ok: true; done?: number; cited?: number; charged?: number } | { ok: false; code: AiScheduleError | "no_profile" | "missing" | "price" | "balance" | "failed"; cost?: number; balance?: number };

const PATH = "/app/ai-overview";

async function mainProfile(): Promise<{ accountId: string; profileId: string } | null> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const profile = await db.googleProfile.findFirst({ where: { accountId: user.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true } });
  return profile ? { accountId: user.accountId, profileId: profile.id } : null;
}

export async function saveAiScheduleAction(request: { searches: string[]; engines: string[]; country: string; frequency: string; weekday: number; hour: number; timeZone: string }): Promise<ScheduleActionResult> {
  const owner = await mainProfile();
  if (!owner) return { ok: false, code: "no_profile" };
  const input = readAiScheduleInput({ searches: request?.searches, engines: request?.engines, country: request?.country, frequency: request?.frequency, weekday: Number(request?.weekday), hour: Number(request?.hour), timeZone: request?.timeZone });
  if (typeof input === "string") return { ok: false, code: input };
  await saveAiSchedule(owner.accountId, owner.profileId, input);
  revalidatePath(PATH);
  return { ok: true };
}

export async function setAiScheduleActiveAction(active: boolean): Promise<ScheduleActionResult> {
  const owner = await mainProfile();
  if (!owner) return { ok: false, code: "no_profile" };
  if (!(await setAiScheduleActive(owner.accountId, owner.profileId, active === true))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteAiScheduleAction(): Promise<ScheduleActionResult> {
  const owner = await mainProfile();
  if (!owner) return { ok: false, code: "no_profile" };
  if (!(await deleteAiSchedule(owner.accountId, owner.profileId))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true };
}

export async function runAiScheduleNowAction(confirmedCost: number): Promise<ScheduleActionResult> {
  const owner = await mainProfile();
  if (!owner) return { ok: false, code: "no_profile" };
  const result = await runAiScheduleNow(owner.accountId, owner.profileId, Number(confirmedCost));
  revalidatePath(PATH);
  if (result.ok) return { ok: true, done: result.result.feitas, cited: result.result.citado, charged: result.result.charged };
  if (result.codigo === "nao_achou") return { ok: false, code: "missing" };
  if (result.codigo === "confirmar") return { ok: false, code: "price", cost: result.custo };
  if (result.codigo === "saldo") return { ok: false, code: "balance", cost: result.custo, balance: result.saldo };
  if (result.codigo === "sem_perfil") return { ok: false, code: "no_profile" };
  return { ok: false, code: "failed" };
}
