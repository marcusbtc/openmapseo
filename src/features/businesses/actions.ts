"use server";

import { revalidatePath } from "next/cache";

import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { canViewProfile, hasPermission } from "@/features/team/scope";
import { refreshList } from "@/platform/google-business/locations-refresh";
import { setPrimary, saveSelection } from "@/platform/google-business/locations-store";

export type BusinessesResult =
  | { ok: true; usedItems?: number; total?: number; withError?: number }
  | { ok: false; codigo: "sessao" | "papel" | "sem_conexao" | "espere" | "falhou" | "invalida"; mensagem?: string };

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

export async function updateBusinessesAction(): Promise<BusinessesResult> {
  const d = await owner();
  if ("erro" in d) return { ok: false, codigo: d.erro };
  try {
    const r = await refreshList(d.accountId);
    if (!r.ok) return r.mensagem === "wait" ? { ok: false, codigo: "espere" } : { ok: false, codigo: "falhou", mensagem: r.mensagem };
    refreshScreens();
    return { ok: true, total: r.total, withError: r.withError };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}

export async function setPrimaryAction(profileId: string): Promise<BusinessesResult> {
  const d = await owner(false);
  if ("erro" in d) return { ok: false, codigo: d.erro };
  if (typeof profileId !== "string" || profileId.length > 64) return { ok: false, codigo: "invalida" };
  if (!(await hasPermission("escrever")) || !(await canViewProfile(profileId))) return { ok: false, codigo: "papel" };
  try {
    const r = await setPrimary(d.accountId, profileId);
    if (!r.ok) return { ok: false, codigo: "invalida" };
    refreshScreens();
    return { ok: true };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}
