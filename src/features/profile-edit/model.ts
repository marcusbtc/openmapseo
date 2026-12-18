import { DESCRIPTION_MAX, descriptionProblems } from "@/features/description-writer/model";
import { sameValue, type FieldValues } from "@/platform/google-business/location-fields";

export const EDITABLE_FIELDS = ["title", "phone", "website", "categories", "description"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export const TITLE_MAX = 100;
export const WEBSITE_MAX = 2000;
export const ADDITIONAL_CATEGORIES_MAX = 9;

export type CategoryRef = { name: string; displayName: string | null };

export type FieldsInput = {
  title?: string;
  phone?: string;
  website?: string;
  primaryCategory?: CategoryRef;
  additionalCategories?: CategoryRef[];
  description?: string;
};

export const INPUT_ERRORS = ["nothing", "title_empty", "title_long", "phone_invalid", "website_invalid", "category_invalid", "categories_many", "category_repeated", "description_empty", "description_long", "description_rules"] as const;
export type InputError = (typeof INPUT_ERRORS)[number];

export type ReadInput = { ok: true; input: FieldsInput } | { ok: false; error: InputError };

export type FieldDiff = { field: EditableField; before: unknown; after: unknown };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const squash = (v: string) => v.replace(/\s+/g, " ").trim();

class Refused extends Error {
  constructor(readonly code: InputError) {
    super(code);
  }
}

function readTitle(v: unknown): string {
  const title = typeof v === "string" ? squash(v) : "";
  if (!title) throw new Refused("title_empty");
  if ([...title].length > TITLE_MAX) throw new Refused("title_long");
  return title;
}

function readPhone(v: unknown): string {
  const phone = typeof v === "string" ? squash(v) : "";
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "").length;
  if (!/^\+?[\d\s().-]+$/.test(phone) || digits < 6 || digits > 20) throw new Refused("phone_invalid");
  return phone;
}

function readWebsite(v: unknown): string {
  const raw = typeof v === "string" ? v.trim() : "";
  if (!raw) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Refused("website_invalid");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".") || /\s/.test(raw) || withScheme.length > WEBSITE_MAX) throw new Refused("website_invalid");
  return withScheme;
}

function readDescription(v: unknown, name: string): string {
  const text = typeof v === "string" ? v.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim() : "";
  if (!text) throw new Refused("description_empty");
  if ([...text].length > DESCRIPTION_MAX) throw new Refused("description_long");
  if (descriptionProblems(text, name).length) throw new Refused("description_rules");
  return text;
}

export function categoryId(v: unknown): string | null {
  const raw = typeof v === "string" ? v.trim() : "";
  const id = raw.startsWith("categories/") ? raw : raw.startsWith("gcid:") ? `categories/${raw}` : "";
  return /^categories\/gcid:[A-Za-z0-9_]{1,120}$/.test(id) ? id : null;
}

function readCategory(v: unknown): CategoryRef {
  const c = typeof v === "string" ? { name: v } : obj(v);
  const name = categoryId(c.name);
  if (!name) throw new Refused("category_invalid");
  const label = typeof c.displayName === "string" ? squash(c.displayName).slice(0, 120) : "";
  return { name, displayName: label || null };
}

export function readFieldsInput(raw: unknown, businessName = ""): ReadInput {
  const r = obj(raw);
  const input: FieldsInput = {};
  try {
    if (r.title !== undefined) input.title = readTitle(r.title);
    if (r.phone !== undefined) input.phone = readPhone(r.phone);
    if (r.website !== undefined) input.website = readWebsite(r.website);
    if (r.primaryCategory !== undefined) input.primaryCategory = readCategory(r.primaryCategory);
    if (r.additionalCategories !== undefined) {
      const extra = list(r.additionalCategories);
      if (extra.length > ADDITIONAL_CATEGORIES_MAX) throw new Refused("categories_many");
      input.additionalCategories = extra.map(readCategory);
    }
    if (r.description !== undefined) input.description = readDescription(r.description, typeof r.title === "string" ? r.title : businessName);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.code };
    throw e;
  }
  if (!Object.keys(input).length) return { ok: false, error: "nothing" };
  const names = [input.primaryCategory?.name, ...(input.additionalCategories ?? []).map((c) => c.name)].filter(Boolean);
  if (new Set(names).size !== names.length) return { ok: false, error: "category_repeated" };
  return { ok: true, input };
}

function liveCategory(v: unknown): CategoryRef | null {
  const c = obj(v);
  return typeof c.name === "string" ? { name: c.name, displayName: typeof c.displayName === "string" ? c.displayName : null } : null;
}

export function wantedValues(input: FieldsInput, live: FieldValues): FieldValues {
  const out: FieldValues = {};
  if (input.title !== undefined) out.title = input.title;
  if (input.description !== undefined) out.description = input.description;
  if (input.website !== undefined) out.website = input.website || null;
  if (input.phone !== undefined) {
    const extra = list(obj(live.phone).additionalPhones).filter((p): p is string => typeof p === "string");
    out.phone = input.phone || extra.length ? { primaryPhone: input.phone || null, additionalPhones: extra } : null;
  }
  if (input.primaryCategory || input.additionalCategories) {
    const current = obj(live.categories);
    const primary = input.primaryCategory ?? liveCategory(current.primaryCategory);
    const extra = input.additionalCategories ?? list(current.additionalCategories).map(liveCategory).filter((c): c is CategoryRef => c !== null);
    out.categories = { primaryCategory: primary, additionalCategories: extra.filter((c) => c.name !== primary?.name) };
  }
  return out;
}

export function fieldDiffs(live: FieldValues, wanted: FieldValues): FieldDiff[] {
  return EDITABLE_FIELDS.filter((field) => field in wanted && !sameValue(field, live[field] ?? null, wanted[field] ?? null)).map((field) => ({ field, before: live[field] ?? null, after: wanted[field] ?? null }));
}

export function needsReverification(diffs: readonly FieldDiff[]): boolean {
  return diffs.some((d) => d.field === "title");
}

export function isEditableField(v: unknown): v is EditableField {
  return typeof v === "string" && (EDITABLE_FIELDS as readonly string[]).includes(v);
}

export const FIELD_ATTR: Record<EditableField, string> = { title: "name", phone: "phone", website: "website", categories: "categories", description: "description" };
