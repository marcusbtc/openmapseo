"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { inviteMember } from "@/features/team/invite-mail";
import { updateMember, removeMember, revokeInvite } from "@/features/team/team";
import { requirePermission } from "@/features/team/scope";
import { ROLES } from "@/features/team/roles";

export type TeamResult = { ok: boolean; mensagem: string; link?: string } | null;

function profilesOf(f: FormData): string[] {
  return f
    .getAll("perfis")
    .map(String)
    .filter((v) => v.length > 0 && v.length <= 64)
    .slice(0, 5000);
}

async function lock() {
  try {
    return await requirePermission("gerirEquipe");
  } catch {
    return null;
  }
}

export async function inviteAction(_: TeamResult, f: FormData): Promise<TeamResult> {
  const t = await getTranslations("app.equipe");
  const e = await lock();
  if (!e) return { ok: false, mensagem: t("errOwnerOnly") };
  const r = z
    .object({ email: z.string().trim().toLowerCase().email(t("errEmail")).max(200), papel: z.enum(ROLES) })
    .safeParse({ email: f.get("email"), papel: f.get("papel") });
  if (!r.success) return { ok: false, mensagem: r.error.issues[0]?.message ?? t("errGeneric") };
  const c = await inviteMember(e.accountId, e.userId, r.data.email, r.data.papel, profilesOf(f), t as unknown as Parameters<typeof inviteMember>[5]);
  if (!c.ok) return { ok: false, mensagem: t(c.codigo === "ja_membro" ? "errAlreadyMember" : c.codigo === "email_em_uso" ? "errEmailInUse" : "errPickClients") };
  revalidatePath("/app/team");
  return { ok: true, mensagem: t(c.emailed ? "invitedMail" : "invitedLink", { email: r.data.email }), link: c.link };
}

export async function revokeInviteAction(id: string): Promise<void> {
  const e = await lock();
  if (!e || typeof id !== "string" || id.length > 64) return;
  await revokeInvite(e.accountId, id);
  revalidatePath("/app/team");
}

export async function updateMemberAction(_: TeamResult, f: FormData): Promise<TeamResult> {
  const t = await getTranslations("app.equipe");
  const e = await lock();
  if (!e) return { ok: false, mensagem: t("errOwnerOnly") };
  const r = z.object({ alvo: z.string().min(1).max(64), papel: z.enum(ROLES) }).safeParse({ alvo: f.get("alvo"), papel: f.get("papel") });
  if (!r.success) return { ok: false, mensagem: t("errGeneric") };
  const res = await updateMember(e.accountId, e.userId, r.data.alvo, r.data.papel, profilesOf(f));
  if (!res.ok) return { ok: false, mensagem: t(`err.${res.codigo}`) };
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: t("saved") };
}

export async function removeMemberAction(id: string): Promise<void> {
  const e = await lock();
  if (!e || typeof id !== "string" || id.length > 64) return;
  await removeMember(e.accountId, e.userId, id);
  revalidatePath("/app/team");
}
