"use server";

import { revalidatePath } from "next/cache";

import { previewPlace } from "@/features/grid/store";
import type { ProfilePosition } from "@/features/grid/center";
import { can, sees } from "@/features/team/roles";
import { currentScope, type Scope } from "@/features/team/scope";

import { readCampaignInput, type CampaignInputError } from "./model";
import { createCampaign, deleteCampaign, readCampaign, setCampaignActive, updateCampaign } from "./store";

export type CampaignFormInput = {
  id?: string;
  profileId: string;
  keywords: string;
  size: number;
  pins?: ReadonlyArray<readonly [number, number]>;
  spacingKm: number;
  level: string;
  frequency: string;
  weekday: number;
  hour: number;
  timeZone?: string;
  language: string;
  center?: { latitude: number; longitude: number } | null;
  runNow?: boolean;
};

export type CampaignActionResult = { ok: true; id: string } | { ok: false; codigo: "sessao" | "papel" | "sem_perfil" | "nao_achou" | "falhou" | "center_too_far" | CampaignInputError };

async function editor(): Promise<Scope | null> {
  const scope = await currentScope();
  return scope && can(scope.papel, "gerirConta") ? scope : null;
}

function refresh() {
  revalidatePath("/app/grid/scheduled");
  revalidatePath("/app/grid");
}

export async function saveCampaignAction(input: CampaignFormInput): Promise<CampaignActionResult> {
  const scope = await editor();
  if (!scope) return { ok: false, codigo: (await currentScope()) ? "papel" : "sessao" };
  if (typeof input?.profileId !== "string" || !sees(scope.perfis, input.profileId)) return { ok: false, codigo: "sem_perfil" };
  const parsed = readCampaignInput({
    keywords: input.keywords,
    size: Number(input.size),
    pins: input.pins,
    spacingKm: Number(input.spacingKm),
    level: input.level,
    frequency: input.frequency,
    weekday: Number(input.weekday),
    hour: Number(input.hour),
    timeZone: input.timeZone,
    language: input.language,
    center: input.center ?? null,
  });
  if (typeof parsed === "string") return { ok: false, codigo: parsed };
  try {
    if (input.id) {
      const current = await readCampaign(scope.accountId, String(input.id));
      if (!current || !sees(scope.perfis, current.profileId)) return { ok: false, codigo: "nao_achou" };
      const saved = await updateCampaign(scope.accountId, current.id, { ...parsed, center: parsed.center ?? null, ...(input.profileId === current.profileId ? {} : { profileId: input.profileId }) });
      if (!saved.ok) return saved;
      refresh();
      return { ok: true, id: saved.campaign.id };
    }
    const saved = await createCampaign(scope.accountId, input.profileId, parsed, { runNow: input.runNow === true });
    if (!saved.ok) return { ok: false, codigo: saved.codigo };
    refresh();
    return { ok: true, id: saved.campaign.id };
  } catch {
    return { ok: false, codigo: "falhou" };
  }
}

async function owned(id: string): Promise<{ scope: Scope; id: string } | { ok: false; codigo: "sessao" | "papel" | "nao_achou" }> {
  const scope = await editor();
  if (!scope) return { ok: false, codigo: (await currentScope()) ? "papel" : "sessao" };
  const current = await readCampaign(scope.accountId, String(id));
  if (!current || !sees(scope.perfis, current.profileId)) return { ok: false, codigo: "nao_achou" };
  return { scope, id: current.id };
}

export async function setCampaignActiveAction(id: string, active: boolean): Promise<CampaignActionResult> {
  const found = await owned(id);
  if (!("scope" in found)) return found;
  const saved = await setCampaignActive(found.scope.accountId, found.id, active === true);
  if (!saved.ok) return saved;
  refresh();
  return { ok: true, id: found.id };
}

export async function deleteCampaignAction(id: string): Promise<CampaignActionResult> {
  const found = await owned(id);
  if (!("scope" in found)) return found;
  if (!(await deleteCampaign(found.scope.accountId, found.id))) return { ok: false, codigo: "nao_achou" };
  refresh();
  return { ok: true, id: found.id };
}

export type PreviewResult = { position: ProfilePosition | null; address: string | null; city: string | null };

export async function campaignPreviewAction(profileId: string): Promise<PreviewResult> {
  const scope = await currentScope();
  if (!scope || typeof profileId !== "string" || !sees(scope.perfis, profileId)) return { position: null, address: null, city: null };
  return previewPlace(scope.accountId, profileId);
}
