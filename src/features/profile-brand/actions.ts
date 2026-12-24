"use server";

import { revalidatePath } from "next/cache";

import type { LogoChange } from "@/features/agency/brand-save";
import { businessForAction } from "@/features/businesses/scoped-business";
import { errorText, serverTranslation } from "@/platform/i18n/server";

import { REFERENCES_MAX } from "./model";
import { addReference, removeReference, saveProfileBrand, type ReferenceChange } from "./save";

export type ProfileBrandResult = { ok: boolean; message: string };
export type ReferenceResult = { ok: true; references: string[] } | { ok: false; message: string };

const PERMISSION = "gerirConta";

function logoChange(form: FormData): LogoChange {
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) return { kind: "file", file };
  return form.get("removeLogo") === "on" ? { kind: "remove" } : { kind: "keep" };
}

export async function saveProfileBrandAction(profileId: string, form: FormData): Promise<ProfileBrandResult> {
  const { accountId, business } = await businessForAction(profileId, PERMISSION);
  const t = await serverTranslation("app.brand");
  const sent = (name: string) => (form.has(name) ? form.get(name) : undefined);
  const saved = await saveProfileBrand(accountId, business.id, { color: sent("color"), accent: sent("accent"), imageStyle: sent("imageStyle"), onReports: sent("onReports") }, logoChange(form));
  if (!saved.ok) return { ok: false, message: "field" in saved ? t(saved.field === "imageStyle" ? "profile.styleError" : "profile.colorError") : ((await errorText(saved.image)) ?? t("logoFailed")) };
  revalidatePath("/app/brand", "layout");
  return { ok: true, message: t("saved") };
}

async function referenceResult(result: ReferenceChange): Promise<ReferenceResult> {
  if (result.ok) {
    revalidatePath("/app/brand", "layout");
    return { ok: true, references: result.references };
  }
  const t = await serverTranslation("app.brand.profile");
  if ("reason" in result) return { ok: false, message: result.reason === "full" ? t("referencesFull", { max: REFERENCES_MAX }) : t("referenceFailed") };
  return { ok: false, message: (await errorText(result.image)) ?? t("referenceFailed") };
}

export async function addReferenceAction(profileId: string, form: FormData): Promise<ReferenceResult> {
  const { accountId, business } = await businessForAction(profileId, PERMISSION);
  const file = form.get("photo");
  const bytes = file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
  return referenceResult(await addReference(accountId, business.id, bytes));
}

export async function removeReferenceAction(profileId: string, url: string): Promise<ReferenceResult> {
  const { accountId, business } = await businessForAction(profileId, PERMISSION);
  return referenceResult(await removeReference(accountId, business.id, String(url)));
}
