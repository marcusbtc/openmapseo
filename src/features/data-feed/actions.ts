"use server";

import { revalidatePath } from "next/cache";

import { hasPermission } from "@/features/team/scope";
import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";

import { createFeedToken, revokeFeedToken } from "./token";

async function manager(): Promise<string | null> {
  const [appSession, session] = await Promise.all([getAppSession(), auth()]);
  const role = session?.user?.role;
  if (!appSession.accountId || (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN")) return null;
  if (!(await hasPermission("gerirConta"))) return null;
  return appSession.accountId;
}

export async function createFeedTokenAction(): Promise<{ ok: true; token: string; prefix: string } | { ok: false; code: "role" }> {
  const accountId = await manager();
  if (!accountId) return { ok: false, code: "role" };
  const created = await createFeedToken(accountId);
  revalidatePath("/app/connections");
  return { ok: true, token: created.token, prefix: created.prefix };
}

export async function revokeFeedTokenAction(): Promise<{ ok: boolean; code?: "role" }> {
  const accountId = await manager();
  if (!accountId) return { ok: false, code: "role" };
  await revokeFeedToken(accountId);
  revalidatePath("/app/connections");
  return { ok: true };
}
