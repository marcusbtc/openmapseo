"use server";

import { revalidatePath } from "next/cache";

import { getAppSession } from "@/platform/auth/app-session";
import { businessForAction } from "@/features/businesses/scoped-business";
import { saveTracking } from "@/features/tracking/store";
import { isKind, readChoice } from "@/features/tracking/model";
import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";
import { readKeyword } from "@/features/grid/model";

export type TrackingResult = { ok: true } | { ok: false; code: "sessao" | "papel" | "sem_perfil" | "invalida" | "falhou" };

export async function saveTrackingAction(input: { profileId: string; type: string; frequency: string; keyword?: string; size?: number }): Promise<TrackingResult> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, code: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, code: "papel" };
  if (!(await hasPermission("gerirConta"))) return { ok: false, code: "papel" };
  const { business } = await businessForAction(input?.profileId, "gerirConta");

  const kind = input?.type;
  const choice = readChoice(input?.frequency);
  if (!isKind(kind) || !choice) return { ok: false, code: "invalida" };
  const keyword = kind === "grade" ? readKeyword(typeof input.keyword === "string" ? input.keyword : undefined) : "";
  const size = typeof input.size === "number" ? input.size : 0;
  try {
    const r = await saveTracking(s.accountId, business.id, { type: kind, choice, keyword, size });
    if (!r.ok) return { ok: false, code: r.codigo };
    revalidatePath(kind === "grade" ? "/app/grid" : "/app/health");
    return { ok: true };
  } catch {
    return { ok: false, code: "falhou" };
  }
}
