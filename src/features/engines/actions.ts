"use server";

import { readTarget } from "@/features/extension/target";
import { advanceAccountEngine, startAccountEngine, type EngineStart } from "@/features/engines/run";
import type { Status } from "@/features/engines/flow";
import { requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export type EngineState = EngineStart;

export async function startEngine(engine: string, params: Record<string, string>, key: string, confirmedCost: number): Promise<EngineState> {
  const user = await requireUser();
  await requirePermission("escrever");
  return startAccountEngine(user.accountId, engine, readTarget(params), key, confirmedCost);
}

export async function advanceEngine(id: string): Promise<{ status: Status | "sumiu" }> {
  const user = await requireUser();
  if (typeof id !== "string" || id.length > 64) return { status: "sumiu" };
  const reg = await advanceAccountEngine(user.accountId, id);
  return { status: reg?.status ?? "sumiu" };
}
