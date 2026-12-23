"use server";

import { revalidatePath } from "next/cache";

import { getAppSession } from "@/platform/auth/app-session";
import { businessForAction } from "@/features/businesses/scoped-business";
import { saveTracking } from "@/features/tracking/store";
import { isKind, readChoice } from "@/features/tracking/model";
import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";
import { readKeyword } from "@/features/grid/model";

export type TrackingResult = { ok: true } | { ok: false; codigo: "sessao" | "papel" | "sem_perfil" | "invalida" | "falhou" };

export async function saveTrackingAction(input: { profileId: string; tipo: string; frequencia: string; palavra?: string; tamanho?: number }): Promise<TrackingResult> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, codigo: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, codigo: "papel" };
  if (!(await hasPermission("gerirConta"))) return { ok: false, codigo: "papel" };
  const { business } = await businessForAction(input?.profileId, "gerirConta");

  const kind = input?.tipo;
  const choice = readChoice(input?.frequencia);
  if (!isKind(kind) || !choice) return { ok: false, codigo: "invalida" };
  const keyword = kind === "grade" ? readKeyword(typeof input.palavra === "string" ? input.palavra : undefined) : "";
  const size = typeof input.tamanho === "number" ? input.tamanho : 0;
  try {
    const r = await saveTracking(s.accountId, { type: kind, choice, palavra: keyword, tamanho: size }, new Date(), business.id);
    if (!r.ok) return r;
    revalidatePath(kind === "grade" ? "/app/grid" : "/app/health");
    return { ok: true };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}
