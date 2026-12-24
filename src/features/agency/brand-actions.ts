"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { errorText } from "@/platform/i18n/server";

import { saveBrand, type LogoChange } from "@/features/agency/brand-save";
import { requirePermission } from "@/features/team/scope";

export type BrandResult = { ok: boolean; message: string };

function logoChange(form: FormData): LogoChange {
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) return { kind: "file", file };
  return form.get("removeLogo") === "on" ? { kind: "remove" } : { kind: "keep" };
}

export async function saveBrandAction(form: FormData): Promise<BrandResult> {
  const t = await getTranslations("app.brand");
  let accountId: string;
  try {
    ({ accountId } = await requirePermission("gerirConta"));
  } catch {
    return { ok: false, message: t("notAllowed") };
  }
  const saved = await saveBrand(
    accountId,
    {
      nome: form.get("nome"),
      cor: form.get("cor"),
      site: form.get("site"),
      email: form.get("email"),
      telefone: form.get("telefone"),
      rodape: form.get("rodape"),
      ocultarOpenMap: form.get("ocultarOpenMap"),
    },
    logoChange(form),
  );
  if (!saved.ok) return { ok: false, message: "campo" in saved ? t(`agency.errors.${saved.campo}`) : ((await errorText(saved.logo)) ?? t("logoFailed")) };
  revalidatePath("/app/brand", "layout");
  return { ok: true, message: t("saved") };
}
