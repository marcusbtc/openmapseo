"use server";

import { revalidatePath } from "next/cache";

import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { scopedBusiness, saveChoice } from "@/features/businesses/scoped-business";
import { canViewProfile, currentScope, hasPermission } from "@/features/team/scope";
import { refreshIfStale, refreshList, type UpdateResult } from "@/platform/google-business/locations-refresh";
import { setPrimary, saveSelection } from "@/platform/google-business/locations-store";

export type BusinessesResult =
  | { ok: true; usedItems?: number; total?: number; withError?: number }
  | { ok: false; codigo: "sessao" | "papel" | "sem_conexao" | "espere" | "expirado" | "falhou" | "invalida" | "em_dia"; mensagem?: string };

async function owner(manage = true): Promise<{ accountId: string } | { erro: "sessao" | "papel" }> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { erro: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { erro: "papel" };
  if (manage && !(await hasPermission("gerirConta"))) return { erro: "papel" };
  return { accountId: s.accountId };
}

function refreshScreens(): void {
  revalidatePath("/app", "layout");
}

export async function saveBusinessesAction(ids: string[]): Promise<BusinessesResult> {
  const d = await owner();
  if ("erro" in d) return { ok: false, codigo: d.erro };
  if (!Array.isArray(ids) || ids.length > 5000 || ids.some((i) => typeof i !== "string" || i.length > 64)) return { ok: false, codigo: "invalida" };
  try {
    const r = await saveSelection(d.accountId, ids);
    if (!r.ok) return { ok: false, codigo: r.codigo };
    refreshScreens();
    return { ok: true, usedItems: r.usedItems };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}

const FAILURE_CODES = { wait: "espere", expired: "expirado", not_connected: "sem_conexao", failed: "falhou", fresh: "em_dia" } as const;

async function runRefresh(refresh: (accountId: string) => Promise<UpdateResult>): Promise<BusinessesResult> {
  const d = await owner();
  if ("erro" in d) return { ok: false, codigo: d.erro };
  try {
    const r = await refresh(d.accountId);
    if (r.ok || r.reason !== "fresh") refreshScreens();
    if (!r.ok) return { ok: false, codigo: FAILURE_CODES[r.reason], mensagem: r.reason === "failed" ? r.mensagem : undefined };
    return { ok: true, total: r.total, withError: r.withError };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}

export async function updateBusinessesAction(): Promise<BusinessesResult> {
  return runRefresh((accountId) => refreshList(accountId));
}

export async function refreshStaleBusinessesAction(): Promise<BusinessesResult> {
  return runRefresh((accountId) => refreshIfStale(accountId));
}

export async function chooseBusinessAction(profileId: string): Promise<{ ok: boolean }> {
  const scope = await currentScope();
  const business = scope ? await scopedBusiness(scope, profileId) : null;
  if (!scope || !business) return { ok: false };
  await saveChoice(scope.userId, business.id);
  return { ok: true };
}

export async function setPrimaryAction(profileId: string): Promise<BusinessesResult> {
  const d = await owner(false);
  if ("erro" in d) return { ok: false, codigo: d.erro };
  if (typeof profileId !== "string" || profileId.length > 64) return { ok: false, codigo: "invalida" };
  if (!(await hasPermission("gerirConta")) || !(await canViewProfile(profileId))) return { ok: false, codigo: "papel" };
  try {
    const r = await setPrimary(d.accountId, profileId);
    if (!r.ok) return { ok: false, codigo: "invalida" };
    refreshScreens();
    return { ok: true };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}
