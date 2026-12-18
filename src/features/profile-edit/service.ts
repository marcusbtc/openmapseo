import "server-only";

import { liveDeps as protectionDeps, problemOf, type GoogleProblemCode, type GoogleRunner } from "@/features/profile-protection/service";
import { OPEN_CHANGE, readApproved, readJson } from "@/features/profile-protection/model";
import { db } from "@/platform/db/db";
import type { FieldValues } from "@/platform/google-business/location-fields";
import type { GoogleCategory, LiveProfile } from "@/platform/google-business/location-fields-api";

import { EDITABLE_FIELDS, fieldDiffs, isEditableField, needsReverification, readFieldsInput, wantedValues, type EditableField, type FieldDiff, type InputError } from "./model";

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

function editableValues(live: LiveProfile): FieldValues {
  return Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, live.values[f] ?? null])) as FieldValues;
}

function regionOf(live: LiveProfile): string | null {
  const code = (live.values.address as { regionCode?: unknown } | null)?.regionCode;
  return typeof code === "string" && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : null;
}

export type ReadFields = { ok: true; values: FieldValues; regionCode: string | null; pendingFields: EditableField[] } | Missing | GoogleFailure;

export async function readEditableFields(accountId: string, profileId: string, deps: EditDeps = liveEditDeps()): Promise<ReadFields> {
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  try {
    const live = await deps.google(accountId, profile.googleLocation, (c) => c.read());
    return { ok: true, values: editableValues(live), regionCode: regionOf(live), pendingFields: live.pendingFields.filter(isEditableField) };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}

export type Preview = { ok: true; diffs: FieldDiff[]; reverification: boolean } | Missing | GoogleFailure | { ok: false; code: InputError | "nothing_changed" };

async function profileName(accountId: string, profileId: string): Promise<string> {
  return (await editableProfile(accountId, profileId))?.name ?? "";
}

export async function previewProfileEdit(accountId: string, profileId: string, raw: unknown, deps: EditDeps = liveEditDeps()): Promise<Preview> {
  const read = readFieldsInput(raw, await profileName(accountId, profileId));
  if (!read.ok) return { ok: false, code: read.error };
  const profile = await ready(accountId, profileId);
  if ("ok" in profile) return profile;
  let live: LiveProfile;
  try {
    live = await deps.google(accountId, profile.googleLocation, (c) => c.read());
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
  const diffs = fieldDiffs(live.values, wantedValues(read.input, live.values));
  if (!diffs.length) return { ok: false, code: "nothing_changed" };
  return { ok: true, diffs, reverification: needsReverification(diffs) };
}

export type Applied =
  | { ok: true; diffs: FieldDiff[]; written: EditableField[]; reverification: boolean; protectionUpdated: boolean }
  | { ok: false; code: "no_profile" | "no_google" | InputError | "nothing_changed"; written: EditableField[] }
  | { ok: false; code: GoogleProblemCode; detail: string | null; written: EditableField[] };

async function setApproved(accountId: string, profileId: string, values: FieldValues, now: Date): Promise<FieldValues | null> {
  return db.$transaction(async (tx) => {
    const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
    if (!row) return null;
    const approved = readApproved(row.approvedJson);
    const previous = Object.fromEntries(Object.keys(values).map((f) => [f, approved[f as EditableField] ?? null])) as FieldValues;
    await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify({ ...approved, ...values }), approvedAt: now } });
    return previous;
  });
}

function categoryLabel(v: unknown): string | null {
  const primary = (v as { primaryCategory?: { displayName?: unknown; name?: unknown } | null } | null)?.primaryCategory;
  const label = primary?.displayName ?? primary?.name;
  return typeof label === "string" && label ? label : null;
}

function localUpdate(written: readonly FieldDiff[]): { name?: string; phone?: string | null; site?: string | null; category?: string | null } {
  const data: { name?: string; phone?: string | null; site?: string | null; category?: string | null } = {};
  for (const d of written) {
    if (d.field === "title" && typeof d.after === "string") data.name = d.after;
    if (d.field === "website") data.site = typeof d.after === "string" ? d.after : null;
    if (d.field === "phone") {
      const primary = (d.after as { primaryPhone?: unknown } | null)?.primaryPhone;
      data.phone = typeof primary === "string" ? primary : null;
    }
    if (d.field === "categories") data.category = categoryLabel(d.after);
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
  try {
    await deps.google(accountId, profile.googleLocation, async (client) => {
      const live = await client.read();
      diffs = fieldDiffs(live.values, wantedValues(read.input, live.values));
      if (!diffs.length) return;
      previous = await setApproved(accountId, profileId, Object.fromEntries(diffs.map((d) => [d.field, d.after])) as FieldValues, now);
      for (const d of diffs) {
        await client.write(d.field, d.after, live.values[d.field] ?? null);
        written.push(d);
      }
    });
  } catch (e) {
    failure = problemOf(e);
  }
  if (!failure && !diffs.length) return { ok: false, code: "nothing_changed", written: [] };
  const restore = diffs.filter((d) => !written.includes(d));
  const before: FieldValues | null = previous;
  if (before && restore.length) {
    await db.$transaction(async (tx) => {
      const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
      if (!row) return;
      const approved = readApproved(row.approvedJson);
      for (const d of restore) approved[d.field] = before[d.field] ?? null;
      await tx.profileProtection.update({ where: { id: row.id }, data: { approvedJson: JSON.stringify(approved) } });
    });
  }
  if (written.length) {
    const fields = written.map((d) => d.field);
    await db.$transaction(async (tx) => {
      if (before) {
        const row = await tx.profileProtection.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { id: true } });
        if (row) await tx.profileChange.updateMany({ where: { protectionId: row.id, field: { in: fields }, status: { in: [...OPEN_CHANGE] } }, data: { status: "cleared", resolvedAt: now } });
      }
      await tx.profileEdit.createMany({
        data: written.map((d) => ({ accountId, profileId, field: d.field, beforeJson: JSON.stringify(d.before ?? null), afterJson: JSON.stringify(d.after ?? null), actor: actor.label, via: actor.via, createdAt: now })),
      });
      await tx.googleProfile.update({ where: { id: profileId }, data: localUpdate(written) });
    });
  }
  const fields = written.map((d) => d.field);
  if (failure) return { ok: false, ...failure, written: fields };
  return { ok: true, diffs, written: fields, reverification: needsReverification(diffs), protectionUpdated: before !== null };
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
  const region = /^[A-Za-z]{2}$/.test(regionCode) ? regionCode.toUpperCase() : "US";
  try {
    return { ok: true, categories: await deps.google(accountId, profile.googleLocation, (c) => c.categories(term, region, languageCode)) };
  } catch (e) {
    return { ok: false, ...problemOf(e) };
  }
}
