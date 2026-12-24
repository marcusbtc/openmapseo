import "server-only";

import { editedLocation, rememberAppEdit } from "@/features/alerts/app-changes";
import { sameName, type OwnCategories, type OwnCategory } from "@/features/categories/compare";
import { readCache, writeCache } from "@/features/connections/cache";
import { liveDeps as protectionDeps, problemOf, type GoogleProblemCode, type GoogleRunner } from "@/features/profile-protection/deps";
import { OPEN_CHANGE, readApproved, readJson } from "@/features/profile-protection/model";
import { db } from "@/platform/db/db";
import { displayLines, type AttributeMeta, type FieldValues, type ProtectedField, type ServiceArea } from "@/platform/google-business/location-fields";
import type { GoogleCategory, LiveProfile, LocationFieldsClient } from "@/platform/google-business/location-fields-api";
import { LOCALES } from "@/platform/i18n/locale";

import { categoryLabel, liveCategories } from "./live-categories";
import {
  editProblem,
  fieldDiffs,
  isEditableField,
  isProtectedField,
  needsReverification,
  readFieldsInput,
  wantedValues,
  type AttributeValue,
  type CategoryRef,
  type EditableField,
  type EditProblem,
  type EditValues,
  type FieldDiff,
  type FieldsInput,
  type InputError,
} from "./model";

export type EditDeps = { now: () => Date; google: GoogleRunner };

export function liveEditDeps(): EditDeps {
  const live = protectionDeps();
  return { now: live.now, google: live.google };
}

export type Actor = { label: string; via: "app" | "api" };

type EditableProfile = { id: string; name: string; googleLocation: string };

export async function editableProfile(accountId: string, profileId: string): Promise<EditableProfile | null> {
  const row = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true, googleLocation: { not: null } }, select: { id: true, name: true, googleLocation: true } });
  return row?.googleLocation ? { id: row.id, name: row.name, googleLocation: row.googleLocation } : null;
}

async function googleReady(accountId: string): Promise<boolean> {
  const row = await db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } });
  return Boolean(row?.validatedAt);
}

type Missing = { ok: false; code: "no_profile" | "no_google" };
type GoogleFailure = { ok: false; code: GoogleProblemCode; detail: string | null };

async function ready(accountId: string, profileId: string): Promise<EditableProfile | Missing> {
  const profile = await editableProfile(accountId, profileId);
  if (!profile) return { ok: false, code: "no_profile" };
  if (!(await googleReady(accountId))) return { ok: false, code: "no_google" };
  return profile;
}

function editableValues(live: LiveProfile): EditValues {
  const values: EditValues = {
    title: live.values.title ?? null,
    phone: live.values.phone ?? null,
    website: live.values.website ?? null,
    categories: live.values.categories ?? null,
    description: live.values.description ?? null,
    address: live.values.address ?? null,
    serviceArea: live.serviceArea ?? null,
  };
  if (live.attributesRead) values.attributes = live.values.attributes ?? null;
  return values;
}

export const DEFAULT_ATTRIBUTE_LANGUAGE = "en";

function languageOf(live: LiveProfile, fallback = DEFAULT_ATTRIBUTE_LANGUAGE): string {
  return live.languageCode || fallback;
}

async function readWithMeta(client: LocationFieldsClient, input: FieldsInput): Promise<{ live: LiveProfile; meta: AttributeMeta[] }> {
  const live = await client.read();
  const meta = input.attributes && live.attributesRead ? await client.attributeMetadata(languageOf(live), attributeScope(live)) : [];
  return { live, meta };
}

function attributeScope(live: LiveProfile): { categoryName: string | null; regionCode: string | null } {
  const primary = (live.values.categories as { primaryCategory?: { name?: unknown } | null } | null)?.primaryCategory?.name;
  return { categoryName: typeof primary === "string" && /^categories\/[\w:.-]+$/.test(primary) ? primary : null, regionCode: regionOf(live) };
}

function regionOf(live: LiveProfile): string | null {
  const code = (live.values.address as { regionCode?: unknown } | null)?.regionCode;
  return typeof code === "string" && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : null;
}

export type ReadFields =
  | { ok: true; values: EditValues; regionCode: string | null; pendingFields: EditableField[]; serviceArea: ServiceArea | null; languageCode: string | null; attributesRead: boolean }
  | Missing
  | GoogleFailure;

export async function readEditableFields(accountId: string, profileId: string, deps: EditDeps = liveEditDeps()): Promise<ReadFields> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  try {
    const live = await deps.google(accountId, profile.googleLocation, (c) => c.read());
    return {
      ok: true,
      values: editableValues(live),
      regionCode: regionOf(live),
      pendingFields: live.pendingFields.filter((f): f is ProtectedField & EditableField => isEditableField(f)),
      serviceArea: live.serviceArea ?? null,
      languageCode: live.languageCode ?? null,
      attributesRead: live.attributesRead,
    };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}

export type Preview = { ok: true; diffs: FieldDiff[]; reverification: boolean; labels: Map<string, string> } | Missing | GoogleFailure | { ok: false; code: InputError | EditProblem | "nothing_changed" };

function logged(field: EditableField, value: unknown, labels: ReadonlyMap<string, string>): unknown {
  if (field !== "attributes" || !Array.isArray(value)) return value ?? null;
  return value.map((a) => {
    if (!a || typeof a !== "object") return a;
    const name = String((a as { name?: unknown }).name ?? "").replace(/^.*?(attributes\/)/, "$1");
    const label = labels.get(name);
    return label ? { ...(a as object), displayName: label } : a;
  });
}

function labelsOf(meta: readonly AttributeMeta[]): Map<string, string> {
  return new Map(meta.map((m) => [m.name, m.label]));
}

async function profileName(accountId: string, profileId: string): Promise<string> {
  return (await editableProfile(accountId, profileId))?.name ?? "";
}

export async function previewProfileEdit(accountId: string, profileId: string, raw: unknown, deps: EditDeps = liveEditDeps()): Promise<Preview> {
  const read = readFieldsInput(raw, await profileName(accountId, profileId));
  if (!read.ok) return { ok: false, code: read.error };
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  let read2: { live: LiveProfile; meta: AttributeMeta[] };
  try {
    read2 = await deps.google(accountId, profile.googleLocation, (c) => readWithMeta(c, read.input));
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
  const values = editableValues(read2.live);
  const problem = editProblem(read.input, values, read2.meta);
  if (problem) return { ok: false, code: problem };
  const diffs = fieldDiffs(values, wantedValues(read.input, values, read2.meta));
  if (!diffs.length) return { ok: false, code: "nothing_changed" };
  return { ok: true, diffs, reverification: needsReverification(diffs), labels: labelsOf(read2.meta) };
}

export type Applied =
  | { ok: true; diffs: FieldDiff[]; written: EditableField[]; reverification: boolean; protectionUpdated: boolean; labels: Map<string, string> }
  | { ok: false; code: "no_profile" | "no_google" | InputError | EditProblem | "nothing_changed"; written: EditableField[] }
  | { ok: false; code: GoogleProblemCode; detail: string | null; written: EditableField[] };

async function setApproved(accountId: string, profileId: string, values: FieldValues, now: Date): Promise<FieldValues | null> {
  return db.$transaction(async (tx) => {
    const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
    if (!row) return null;
    const approved = readApproved(row.approvedJson);
    const previous = Object.fromEntries(Object.keys(values).map((f) => [f, approved[f as keyof FieldValues] ?? null])) as FieldValues;
    await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify({ ...approved, ...values }), approvedAt: now } });
    return previous;
  });
}

function primaryLabel(v: unknown): string | null {
  const primary = (v as { primaryCategory?: { displayName?: unknown; name?: unknown } | null } | null)?.primaryCategory;
  const label = primary?.displayName ?? primary?.name;
  return typeof label === "string" && label ? label : null;
}

function additionalLabels(v: unknown): string[] {
  const additional = (v as { additionalCategories?: unknown } | null)?.additionalCategories;
  return Array.isArray(additional) ? additional.map((c) => primaryLabel({ primaryCategory: c })).filter((c) => c !== null) : [];
}

type LocalProfile = { name?: string; phone?: string | null; site?: string | null; category?: string | null; categoriesJson?: string; address?: string | null; city?: string | null };

function localUpdate(written: readonly FieldDiff[]): LocalProfile {
  const data: LocalProfile = {};
  for (const d of written) {
    if (d.field === "title" && typeof d.after === "string") data.name = d.after;
    if (d.field === "website") data.site = typeof d.after === "string" ? d.after : null;
    if (d.field === "phone") {
      const primary = (d.after as { primaryPhone?: unknown } | null)?.primaryPhone;
      data.phone = typeof primary === "string" ? primary : null;
    }
    if (d.field === "categories") {
      data.category = primaryLabel(d.after);
      data.categoriesJson = JSON.stringify(additionalLabels(d.after));
    }
    if (d.field === "address") {
      data.address = displayLines("address", d.after)[0] ?? null;
      const locality = (d.after as { locality?: unknown } | null)?.locality;
      if (typeof locality === "string" && locality) data.city = locality;
    }
  }
  return data;
}

export async function applyProfileEdit(accountId: string, profileId: string, raw: unknown, actor: Actor, deps: EditDeps = liveEditDeps()): Promise<Applied> {
  const read = readFieldsInput(raw, await profileName(accountId, profileId));
  if (!read.ok) return { ok: false, code: read.error, written: [] };
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return { ...profile, written: [] };
  const now = deps.now();
  const written: FieldDiff[] = [];
  let diffs: FieldDiff[] = [];
  let previous: FieldValues | null = null;
  let failure: { code: GoogleProblemCode; detail: string | null } | null = null;
  let refused: EditProblem | null = null;
  let labels = new Map<string, string>();
  try {
    await deps.google(accountId, profile.googleLocation, async (client) => {
      const { live, meta } = await readWithMeta(client, read.input);
      labels = labelsOf(meta);
      const values = editableValues(live);
      refused = editProblem(read.input, values, meta);
      if (refused) return;
      diffs = fieldDiffs(values, wantedValues(read.input, values, meta));
      if (!diffs.length) return;
      const approvedNow = diffs.filter((d) => isProtectedField(d.field));
      if (approvedNow.length) previous = await setApproved(accountId, profileId, Object.fromEntries(approvedNow.map((d) => [d.field, d.after])) as FieldValues, now);
      const location = diffs.filter((d) => d.field === "address" || d.field === "serviceArea");
      if (location.length) {
        await client.writeLocation(Object.fromEntries(location.map((d) => [d.field, d.after])));
        written.push(...location);
      }
      for (const d of diffs) {
        if (d.field === "address" || d.field === "serviceArea") continue;
        await client.write(d.field, d.after, values[d.field] ?? null);
        written.push(d);
      }
    });
  } catch (e) {
    failure = problemOf(e);
  }
  const blocked: EditProblem | null = refused;
  if (blocked) return { ok: false, code: blocked, written: [] };
  if (!failure && !diffs.length) return { ok: false, code: "nothing_changed", written: [] };
  const restore = diffs.filter((d) => !written.includes(d) && isProtectedField(d.field));
  const before: FieldValues | null = previous;
  if (before && restore.length) {
    await db.$transaction(async (tx) => {
      const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
      if (!row) return;
      const approved = readApproved(row.approvedJson);
      for (const d of restore) if (isProtectedField(d.field)) approved[d.field] = before[d.field] ?? null;
      await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify(approved) } });
    });
  }
  if (written.length) {
    const fields = written.map((d) => d.field);
    await db.$transaction(async (tx) => {
      if (before) {
        const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { id: true } });
        if (row) await tx.profileChange.updateMany({ where: { protectionId: row.id, field: { in: fields.filter(isProtectedField) }, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
      }
      await tx.profileEdit.createMany({
        data: written.map((d) => ({ accountId, profileId, field: d.field, beforeJson: JSON.stringify(logged(d.field, d.before, labels)), afterJson: JSON.stringify(logged(d.field, d.after, labels)), actor: actor.label, via: actor.via, createdAt: now })),
      });
      await tx.googleProfile.update({ where: { id: profileId }, data: localUpdate(written) });
    });
    const edited = editedLocation(written);
    await rememberAppEdit(accountId, profileId, edited.location, edited.fields).catch((e) => console.error("[profile-edit] app edit", e));
  }
  const fields = written.map((d) => d.field);
  if (failure) return { ok: false, ...failure, written: fields };
  return { ok: true, diffs, written: fields, reverification: needsReverification(diffs), protectionUpdated: before !== null, labels };
}

export type EditEntry = { id: string; field: EditableField; before: unknown; after: unknown; actor: string; via: "app" | "api"; at: Date };

export async function listProfileEdits(accountId: string, profileId: string, limit = 20): Promise<EditEntry[]> {
  const rows = await db.profileEdit.findMany({ where: { accountId, profileId }, orderBy: [{ createdAt: "desc" }, { field: "asc" }], take: limit });
  return rows
    .filter((r) => isEditableField(r.field))
    .map((r) => ({ id: r.id, field: r.field as EditableField, before: readJson(r.beforeJson), after: readJson(r.afterJson), actor: r.actor, via: r.via === "api" ? "api" : "app", at: r.createdAt }));
}

export type CategorySearch = { ok: true; categories: GoogleCategory[] } | Missing | GoogleFailure;

export async function searchEditCategories(accountId: string, profileId: string, term: string, regionCode: string, languageCode: string, deps: EditDeps = liveEditDeps()): Promise<CategorySearch> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  try {
    return { ok: true, categories: await deps.google(accountId, profile.googleLocation, (c) => c.categories(term, searchRegion(regionCode), languageCode)) };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}

function searchRegion(regionCode: string): string {
  return /^[A-Za-z]{2}$/.test(regionCode) ? regionCode.toUpperCase() : "US";
}

async function categoryNames(client: LocationFieldsClient, ids: readonly string[], languageCode: string): Promise<Map<string, string>> {
  const key = `category-names:${languageCode}:${[...ids].sort().join(",")}`;
  const saved = readCache<Map<string, string>>(key);
  if (saved) return saved;
  const names = new Map((await client.categoryNames(ids, languageCode)).map((c) => [c.name, c.displayName]));
  writeCache(key, names);
  return names;
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();

export type OwnCategoriesRead = { ok: true; own: OwnCategories } | Missing | GoogleFailure;

export async function readOwnCategories(accountId: string, profileId: string, locale: string, deps: EditDeps = liveEditDeps()): Promise<OwnCategoriesRead> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  try {
    const own = await deps.google(accountId, profile.googleLocation, async (client): Promise<OwnCategories> => {
      const { primary, additional } = liveCategories(await client.ownCategories());
      const ids = [...(primary ? [primary] : []), ...additional].map((c) => c.name);
      const read = await Promise.all(LOCALES.map(async (language) => [language, await categoryNames(client, ids, language).catch(() => NO_NAMES)] as const));
      const byLanguage = new Map<string, ReadonlyMap<string, string>>(read);
      const entry = (c: CategoryRef, role: OwnCategory["role"]): OwnCategory => {
        const label = byLanguage.get(locale)?.get(c.name) ?? categoryLabel(c);
        return { label, role, names: [...new Set([label, categoryLabel(c), ...read.flatMap(([, names]) => names.get(c.name) ?? [])])] };
      };
      return {
        list: [...(primary ? [entry(primary, "primary")] : []), ...additional.map((c) => entry(c, "additional"))],
        allLanguages: read.every(([, names]) => ids.every((id) => names.has(id))),
        additionalRead: true,
      };
    });
    return { ok: true, own };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}

export type CategoryFound = { ok: true; category: CategoryRef | null } | Missing | GoogleFailure;

export async function findEditCategory(accountId: string, profileId: string, name: string, regionCode: string, locale: string, deps: EditDeps = liveEditDeps()): Promise<CategoryFound> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  const wanted = sameName(name);
  try {
    const category = await deps.google(accountId, profile.googleLocation, async (client): Promise<CategoryRef | null> => {
      for (const language of [locale, ...LOCALES.filter((l) => l !== locale)]) {
        const found = (await client.categories(name, searchRegion(regionCode), language)).find((c) => sameName(c.displayName) === wanted);
        if (!found) continue;
        if (language === locale) return found;
        const names = await categoryNames(client, [found.name], locale).catch(() => NO_NAMES);
        return { name: found.name, displayName: names.get(found.name) ?? found.displayName };
      }
      return null;
    });
    return { ok: true, category };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}

export type AttributeOption = AttributeMeta & { current: AttributeValue };
export type AttributeOptions = { ok: true; language: string; options: AttributeOption[] } | Missing | GoogleFailure | { ok: false; code: "attributes_unreadable" };

function currentAttribute(raw: unknown, meta: AttributeMeta): AttributeValue {
  const a = raw as { values?: unknown[]; uriValues?: Array<{ uri?: unknown }>; repeatedEnumValue?: { setValues?: unknown[] } } | undefined;
  if (!a) return null;
  if (meta.valueType === "URL") return typeof a.uriValues?.[0]?.uri === "string" ? a.uriValues[0].uri : null;
  if (meta.valueType === "REPEATED_ENUM") return (a.repeatedEnumValue?.setValues ?? []).filter((v): v is string => typeof v === "string");
  const v = a.values?.[0];
  return typeof v === "boolean" || typeof v === "string" ? v : null;
}

export async function readAttributeOptions(accountId: string, profileId: string, fallbackLanguage = DEFAULT_ATTRIBUTE_LANGUAGE, deps: EditDeps = liveEditDeps()): Promise<AttributeOptions> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  try {
    return await deps.google(accountId, profile.googleLocation, async (client): Promise<AttributeOptions> => {
      const live = await client.read();
      if (!live.attributesRead) return { ok: false, code: "attributes_unreadable" };
      const language = languageOf(live, fallbackLanguage);
      const meta = await client.attributeMetadata(language, attributeScope(live));
      const current = new Map((Array.isArray(live.values.attributes) ? live.values.attributes : []).map((a) => [String((a as { name?: unknown }).name ?? "").replace(/^.*attributes\//, "attributes/"), a]));
      return { ok: true, language, options: meta.map((m) => ({ ...m, current: currentAttribute(current.get(m.name), m) })) };
    });
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}
