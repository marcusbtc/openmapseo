"use server";

import { revalidatePath } from "next/cache";

import { can, sees } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { getTranslations } from "next-intl/server";

import type { AttributeChoice, AttributeType, ServiceArea } from "@/platform/google-business/location-fields";
import type { GoogleCategory } from "@/platform/google-business/location-fields-api";

import { liveCategories } from "./live-categories";
import { changedAttributeLines, editLines, type AttributeValue, type CategoryRef, type EditableField, type FieldDiff } from "./model";
import { applyProfileEdit, findEditCategory, previewProfileEdit, readAttributeOptions, readEditableFields, searchEditCategories } from "./service";

export type EditFailure = { ok: false; code: string; detail?: string | null; written?: EditableField[] };

export type LoadedFields = { ok: true; title: string; phone: string; website: string; primary: CategoryRef | null; additional: CategoryRef[]; regionCode: string | null; pending: EditableField[] };

export type DiffLine = { field: EditableField; before: string[]; after: string[] };

type Allowed = { accountId: string; label: string };

async function allowed(profileId: unknown): Promise<Allowed | EditFailure> {
  const [scope, user] = await Promise.all([currentScope(), requireUser()]);
  if (!scope) return { ok: false, code: "role" };
  if (!can(scope.role, "escrever")) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.profiles, profileId)) return { ok: false, code: "no_profile" };
  return { accountId: scope.accountId, label: user.name || user.email };
}

export async function loadProfileFieldsAction(profileId: string): Promise<LoadedFields | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const read = await readEditableFields(who.accountId, profileId);
  if (!read.ok) return { ok: false, code: read.code };
  const phone = read.values.phone as { primaryPhone?: unknown } | null;
  return {
    ok: true,
    title: typeof read.values.title === "string" ? read.values.title : "",
    phone: typeof phone?.primaryPhone === "string" ? phone.primaryPhone : "",
    website: typeof read.values.website === "string" ? read.values.website : "",
    ...liveCategories(read.values.categories),
    regionCode: read.regionCode,
    pending: read.pendingFields,
  };
}

async function lines(diffs: readonly FieldDiff[], labels: ReadonlyMap<string, string>): Promise<DiffLine[]> {
  const t = await getTranslations("app.profileEdit");
  const words = { yes: t("yes"), no: t("no") };
  return diffs.map((d) => (d.field === "attributes" ? { field: d.field, ...changedAttributeLines(d.before, d.after, labels, words) } : { field: d.field, before: editLines(d.field, d.before), after: editLines(d.field, d.after) }));
}

export async function previewProfileFieldsAction(profileId: string, input: unknown): Promise<{ ok: true; diffs: DiffLine[]; reverification: boolean } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const preview = await previewProfileEdit(who.accountId, profileId, input);
  if (!preview.ok) return { ok: false, code: preview.code, ...("detail" in preview ? { detail: preview.detail } : {}) };
  return { ok: true, diffs: await lines(preview.diffs, preview.labels), reverification: preview.reverification };
}

export type LoadedAddress = {
  ok: true;
  address: { lines: string; sublocality: string; locality: string; administrativeArea: string; postalCode: string; regionCode: string | null };
  hidden: boolean;
  serviceArea: ServiceArea | null;
  pending: EditableField[];
};

const appLanguage = (language: string) => (["en", "pt-BR", "es"].includes(language) ? language : "en");

const text = (v: unknown) => (typeof v === "string" ? v : "");

export async function loadProfileAddressAction(profileId: string): Promise<LoadedAddress | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const read = await readEditableFields(who.accountId, profileId);
  if (!read.ok) return { ok: false, code: read.code };
  const a = (read.values.address ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    address: {
      lines: (Array.isArray(a.addressLines) ? a.addressLines : []).map(text).join("\n"),
      sublocality: text(a.sublocality),
      locality: text(a.locality),
      administrativeArea: text(a.administrativeArea),
      postalCode: text(a.postalCode),
      regionCode: text(a.regionCode) || read.serviceArea?.regionCode || read.regionCode,
    },
    hidden: !read.values.address && read.serviceArea?.businessType === "CUSTOMER_LOCATION_ONLY",
    serviceArea: read.serviceArea,
    pending: read.pendingFields.filter((f) => f === "address"),
  };
}

export type LoadedAttribute = { name: string; label: string; group: string; valueType: AttributeType; choices: AttributeChoice[]; current: AttributeValue };

export async function loadProfileAttributesAction(profileId: string, language: string): Promise<{ ok: true; language: string; attributes: LoadedAttribute[] } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const found = await readAttributeOptions(who.accountId, profileId, appLanguage(language));
  if (!found.ok) return { ok: false, code: found.code };
  return { ok: true, language: found.language, attributes: found.options.map((o) => ({ name: o.name, label: o.label, group: o.group, valueType: o.valueType, choices: o.choices, current: o.current })) };
}

export async function saveProfileFieldsAction(profileId: string, input: unknown): Promise<{ ok: true; written: EditableField[]; protectionUpdated: boolean } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const done = await applyProfileEdit(who.accountId, profileId, input, { label: who.label, via: "app" });
  if (done.written.length) {
    revalidatePath("/app/profile");
    revalidatePath(`/app/profile-protection/${profileId}`);
  }
  if (!done.ok) return { ok: false, code: done.code, written: done.written, ...("detail" in done ? { detail: done.detail } : {}) };
  return { ok: true, written: done.written, protectionUpdated: done.protectionUpdated };
}

export async function searchProfileCategoriesAction(profileId: string, term: string, regionCode: string | null, language: string): Promise<{ ok: true; categories: GoogleCategory[] } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  if (typeof term !== "string" || term.trim().length < 2) return { ok: true, categories: [] };
  const found = await searchEditCategories(who.accountId, profileId, term, regionCode ?? "US", appLanguage(language));
  if (!found.ok) return { ok: false, code: found.code };
  return found;
}

export async function findProfileCategoryAction(profileId: string, name: string, regionCode: string | null, language: string): Promise<{ ok: true; category: CategoryRef | null } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  if (typeof name !== "string" || !name.trim()) return { ok: true, category: null };
  const found = await findEditCategory(who.accountId, profileId, name, regionCode ?? "US", appLanguage(language));
  if (!found.ok) return { ok: false, code: found.code };
  return found;
}
