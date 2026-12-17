"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { errorText } from "@/platform/i18n/server";

import { saveBrand, type LogoChange } from "@/features/agency/brand-save";
import { requirePermission } from "@/features/team/scope";

export type BrandResult = { ok: boolean; mensagem: string } | null;

function logoChange(f: FormData): LogoChange {
  const file = f.get("logo");
  if (file instanceof File && file.size > 0) return { kind: "file", file };
  return f.get("tirarLogo") === "on" ? { kind: "remove" } : { kind: "keep" };
}

export async function saveBrandAction(_: BrandResult, f: FormData): Promise<BrandResult> {
  const t = await getTranslations("app.marca");
  let accountId: string;
  try {
    ({ accountId } = await requirePermission("gerirConta"));
  } catch {
    return { ok: false, mensagem: t("errRole") };
  }
  const saved = await saveBrand(
    accountId,
    {
      nome: f.get("nome"),
      cor: f.get("cor"),
      site: f.get("site"),
      email: f.get("email"),
      telefone: f.get("telefone"),
      rodape: f.get("rodape"),
      ocultarOpenMap: f.get("ocultarOpenMap"),
    },
    logoChange(f),
  );
  if (!saved.ok) return { ok: false, mensagem: "campo" in saved ? t(`err.${saved.campo}`) : ((await errorText(saved.logo)) ?? t("errLogo")) };
  revalidatePath("/app/brand");
  return { ok: true, mensagem: t("saved") };
}
