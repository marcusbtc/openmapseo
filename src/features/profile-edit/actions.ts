"use server";

import { revalidatePath } from "next/cache";

import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { displayLines } from "@/platform/google-business/location-fields";
import type { GoogleCategory } from "@/platform/google-business/location-fields-api";

import type { CategoryRef, EditableField, FieldDiff } from "./model";
import { applyProfileEdit, previewProfileEdit, readEditableFields, searchEditCategories } from "./service";

export type EditFailure = { ok: false; code: string; detail?: string | null; written?: EditableField[] };

export type LoadedFields = { ok: true; title: string; phone: string; website: string; primary: CategoryRef | null; additional: CategoryRef[]; regionCode: string | null; pending: EditableField[] };

export type DiffLine = { field: EditableField; before: string[]; after: string[] };

type Allowed = { accountId: string; label: string };

async function allowed(profileId: unknown): Promise<Allowed | EditFailure> {
  const [scope, user] = await Promise.all([currentScope(), requireUser()]);
  if (!scope) return { ok: false, code: "role" };
  if (!can(scope.papel, "escrever")) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.perfis, profileId)) return { ok: false, code: "no_profile" };
  return { accountId: scope.accountId, label: user.nome || user.email };
}

function category(v: unknown): CategoryRef | null {
  const c = v && typeof v === "object" ? (v as { name?: unknown; displayName?: unknown }) : null;
  return typeof c?.name === "string" ? { name: c.name, displayName: typeof c.displayName === "string" ? c.displayName : null } : null;
}

export async function loadProfileFieldsAction(profileId: string): Promise<LoadedFields | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const read = await readEditableFields(who.accountId, profileId);
  if (!read.ok) return { ok: false, code: read.code };
  const phone = read.values.phone as { primaryPhone?: unknown } | null;
  const categories = read.values.categories as { primaryCategory?: unknown; additionalCategories?: unknown } | null;
  return {
    ok: true,
    title: typeof read.values.title === "string" ? read.values.title : "",
    phone: typeof phone?.primaryPhone === "string" ? phone.primaryPhone : "",
    website: typeof read.values.website === "string" ? read.values.website : "",
    primary: category(categories?.primaryCategory),
    additional: (Array.isArray(categories?.additionalCategories) ? categories.additionalCategories : []).map(category).filter((c): c is CategoryRef => c !== null),
    regionCode: read.regionCode,
    pending: read.pendingFields,
  };
}

function lines(diffs: readonly FieldDiff[]): DiffLine[] {
  return diffs.map((d) => ({ field: d.field, before: displayLines(d.field, d.before), after: displayLines(d.field, d.after) }));
}

export async function previewProfileFieldsAction(profileId: string, input: unknown): Promise<{ ok: true; diffs: DiffLine[]; reverification: boolean } | EditFailure> {
  const who = await allowed(profileId);
  if ("ok" in who) return who;
  const preview = await previewProfileEdit(who.accountId, profileId, input);
  if (!preview.ok) return { ok: false, code: preview.code, ...("detail" in preview ? { detail: preview.detail } : {}) };
  return { ok: true, diffs: lines(preview.diffs), reverification: preview.reverification };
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
  const found = await searchEditCategories(who.accountId, profileId, term, regionCode ?? "US", ["en", "pt-BR", "es"].includes(language) ? language : "en");
  if (!found.ok) return { ok: false, code: found.code };
  return found;
}
