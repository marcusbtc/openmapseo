"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";

import { readAiScheduleInput, type AiScheduleError } from "./schedule-model";
import { deleteAiSchedule, runAiScheduleNow, saveAiSchedule, setAiScheduleActive } from "./schedule-store";

export type ScheduleActionResult = { ok: true; done?: number; cited?: number; charged?: number } | { ok: false; code: AiScheduleError | "no_profile" | "missing" | "price" | "balance" | "failed"; cost?: number; balance?: number };

const PATH = "/app/ai-overview";

async function pageBusiness(profileId: unknown): Promise<{ accountId: string; profileId: string }> {
  const { accountId, business } = await businessForAction(profileId);
  return { accountId, profileId: business.id };
}

export async function saveAiScheduleAction(profileId: string, request: { searches: string[]; engines: string[]; country: string; frequency: string; weekday: number; hour: number; timeZone: string }): Promise<ScheduleActionResult> {
  const owner = await pageBusiness(profileId);
  const input = readAiScheduleInput({ searches: request?.searches, engines: request?.engines, country: request?.country, frequency: request?.frequency, weekday: Number(request?.weekday), hour: Number(request?.hour), timeZone: request?.timeZone });
  if (typeof input === "string") return { ok: false, code: input };
  await saveAiSchedule(owner.accountId, owner.profileId, input);
  revalidatePath(PATH);
  return { ok: true };
}

export async function setAiScheduleActiveAction(profileId: string, active: boolean): Promise<ScheduleActionResult> {
  const owner = await pageBusiness(profileId);
  if (!(await setAiScheduleActive(owner.accountId, owner.profileId, active === true))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteAiScheduleAction(profileId: string): Promise<ScheduleActionResult> {
  const owner = await pageBusiness(profileId);
  if (!(await deleteAiSchedule(owner.accountId, owner.profileId))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true };
}

export async function runAiScheduleNowAction(profileId: string, confirmedCost: number): Promise<ScheduleActionResult> {
  const owner = await pageBusiness(profileId);
  const result = await runAiScheduleNow(owner.accountId, owner.profileId, Number(confirmedCost));
  revalidatePath(PATH);
  if (result.ok) return { ok: true, done: result.result.feitas, cited: result.result.citado, charged: result.result.charged };
  if (result.codigo === "nao_achou") return { ok: false, code: "missing" };
  if (result.codigo === "confirmar") return { ok: false, code: "price", cost: result.custo };
  if (result.codigo === "saldo") return { ok: false, code: "balance", cost: result.custo, balance: result.saldo };
  if (result.codigo === "sem_perfil") return { ok: false, code: "no_profile" };
  return { ok: false, code: "failed" };
}
