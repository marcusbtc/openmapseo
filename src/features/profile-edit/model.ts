import { DESCRIPTION_MAX, descriptionProblems } from "@/features/description-writer/model";
import {
  attributeId,
  attributeKeys,
  displayLines,
  PROTECTED_FIELDS,
  readAddress,
  readAttributes,
  sameValue,
  type AttributeMeta,
  type ProtectedField,
  type ServiceArea,
} from "@/platform/google-business/location-fields";

export const EDITABLE_FIELDS = ["title", "phone", "website", "categories", "description", "address", "serviceArea", "attributes"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export type EditValues = Partial<Record<EditableField, unknown>>;

export const ADDRESS_LINES_MAX = 5;
export const ADDRESS_PART_MAX = 80;
export const POSTAL_CODE_MAX = 20;

export type AddressInput = { addressLines: string[]; sublocality: string; locality: string; administrativeArea: string; postalCode: string };
export type AttributeValue = boolean | string | string[] | null;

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
  address?: AddressInput;
  hideAddress?: boolean;
  keepServiceAreas?: string[];
  attributes?: Record<string, AttributeValue>;
};

export const INPUT_ERRORS = [
  "nothing",
  "title_empty",
  "title_long",
  "phone_invalid",
  "website_invalid",
  "category_invalid",
  "categories_many",
  "category_repeated",
  "description_empty",
  "description_long",
  "description_rules",
  "address_empty",
  "address_long",
  "address_invalid",
  "attribute_invalid",
] as const;
export type InputError = (typeof INPUT_ERRORS)[number];

export type ReadInput = { ok: true; input: FieldsInput } | { ok: false; error: InputError };

export type FieldDiff = { field: EditableField; before: unknown; after: unknown };

export const EDIT_PROBLEMS = ["area_needed", "area_unknown", "attribute_unknown", "attribute_value", "attribute_url", "attributes_unreadable", "address_empty"] as const;
export type EditProblem = (typeof EDIT_PROBLEMS)[number];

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

function addressPart(v: unknown, max: number): string {
  const text = typeof v === "string" ? squash(v) : "";
  if ([...text].length > max) throw new Refused("address_long");
  return text;
}

function readAddressInput(v: unknown): AddressInput {
  const a = obj(v);
  const raw = typeof a.addressLines === "string" ? a.addressLines.split(/\r?\n/) : list(a.addressLines);
  if (!Array.isArray(raw) || !raw.every((l) => typeof l === "string")) throw new Refused("address_invalid");
  const lines = raw.map((l) => addressPart(l, ADDRESS_PART_MAX)).filter(Boolean);
  if (!lines.length) throw new Refused("address_empty");
  if (lines.length > ADDRESS_LINES_MAX) throw new Refused("address_long");
  return {
    addressLines: lines,
    sublocality: addressPart(a.sublocality, ADDRESS_PART_MAX),
    locality: addressPart(a.locality, ADDRESS_PART_MAX),
    administrativeArea: addressPart(a.administrativeArea, ADDRESS_PART_MAX),
    postalCode: addressPart(a.postalCode, POSTAL_CODE_MAX),
  };
}

function readKeepAreas(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && x.trim().length <= 200)) throw new Refused("address_invalid");
  return v.map((x: string) => x.trim()).filter(Boolean);
}

const ATTRIBUTE_NAME = /^(attributes\/)?[a-z0-9_]{1,120}$/;

function readAttributeInput(v: unknown): Record<string, AttributeValue> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Refused("attribute_invalid");
  const out: Record<string, AttributeValue> = {};
  for (const [key, value] of Object.entries(v as Obj)) {
    const name = key.trim();
    if (!ATTRIBUTE_NAME.test(name)) throw new Refused("attribute_invalid");
    const ok = value === null || typeof value === "boolean" || (typeof value === "string" && value.length <= 2000) || (Array.isArray(value) && value.every((x) => typeof x === "string" && x.length <= 200));
    if (!ok) throw new Refused("attribute_invalid");
    out[name.startsWith("attributes/") ? name : `attributes/${name}`] = value as AttributeValue;
  }
  if (!Object.keys(out).length) throw new Refused("attribute_invalid");
  return out;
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
    if (r.address !== undefined) input.address = readAddressInput(r.address);
    if (r.hideAddress !== undefined) {
      if (typeof r.hideAddress !== "boolean") throw new Refused("address_invalid");
      input.hideAddress = r.hideAddress;
    }
    if (r.keepServiceAreas !== undefined) input.keepServiceAreas = readKeepAreas(r.keepServiceAreas);
    if (r.attributes !== undefined) input.attributes = readAttributeInput(r.attributes);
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

function liveArea(v: unknown): ServiceArea | null {
  const a = obj(v);
  return a.businessType === "CUSTOMER_LOCATION_ONLY" || a.businessType === "CUSTOMER_AND_BUSINESS_LOCATION" ? (v as ServiceArea) : null;
}

function areaMatches(place: { placeName: string; placeId: string | null }, wanted: string): boolean {
  return place.placeId === wanted || place.placeName.toLowerCase() === wanted.toLowerCase();
}

function wantedAddress(input: AddressInput, live: EditValues): unknown {
  const current = obj(live.address);
  const area = liveArea(live.serviceArea);
  const regionCode = typeof current.regionCode === "string" ? current.regionCode : area?.regionCode;
  return readAddress({ ...input, regionCode, languageCode: current.languageCode });
}

function wantedArea(input: FieldsInput, live: EditValues): ServiceArea | null | undefined {
  const area = liveArea(live.serviceArea);
  if (!area) return undefined;
  let next: ServiceArea = area;
  let touched = false;
  if (input.hideAddress === true && area.businessType !== "CUSTOMER_LOCATION_ONLY") {
    next = { ...next, businessType: "CUSTOMER_LOCATION_ONLY" };
    touched = true;
  }
  if (input.hideAddress === false && area.businessType === "CUSTOMER_LOCATION_ONLY") {
    next = { ...next, businessType: "CUSTOMER_AND_BUSINESS_LOCATION" };
    touched = true;
  }
  if (input.keepServiceAreas) {
    const keep = input.keepServiceAreas;
    next = { ...next, places: next.places.filter((p) => keep.some((k) => areaMatches(p, k))) };
    touched = true;
  }
  if (!touched) return undefined;
  if (!next.places.length && next.businessType === "CUSTOMER_AND_BUSINESS_LOCATION") return null;
  return next;
}

function attributeEntry(name: string, value: Exclude<AttributeValue, null>, meta: AttributeMeta): Obj {
  if (meta.valueType === "URL") return { name, uriValues: [{ uri: urlOf(value) ?? "" }] };
  if (meta.valueType === "REPEATED_ENUM") {
    const set = (value as string[]).filter((v, i, all) => all.indexOf(v) === i);
    return { name, repeatedEnumValue: { setValues: set, unsetValues: meta.choices.map((c) => c.value).filter((v) => !set.includes(v)) } };
  }
  return { name, values: [value] };
}

function wantedAttributes(changes: Record<string, AttributeValue>, live: unknown, meta: readonly AttributeMeta[]): unknown {
  const byName = new Map<string, Obj>();
  for (const a of list(live).map(obj)) {
    const name = attributeId(String(a.name ?? ""));
    byName.set(name, { ...a, name });
  }
  for (const [name, value] of Object.entries(changes)) {
    const m = meta.find((x) => x.name === name);
    if (value === null || !m) byName.delete(name);
    else byName.set(name, attributeEntry(name, value, m));
  }
  return readAttributes({ attributes: [...byName.values()] });
}

export function wantedValues(input: FieldsInput, live: EditValues, meta: readonly AttributeMeta[] = []): EditValues {
  const out: EditValues = {};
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
  if (input.address) out.address = wantedAddress(input.address, live);
  if (input.hideAddress === true) out.address = null;
  const area = wantedArea(input, live);
  if (area !== undefined) out.serviceArea = area;
  if (input.attributes) out.attributes = wantedAttributes(input.attributes, live.attributes, meta);
  return out;
}

function urlOf(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    return readWebsite(v) || null;
  } catch {
    return null;
  }
}

function attributeProblem(name: string, value: AttributeValue, meta: readonly AttributeMeta[]): EditProblem | null {
  const m = meta.find((x) => x.name === name);
  if (!m) return "attribute_unknown";
  if (value === null) return null;
  const choices = m.choices.map((c) => c.value);
  if (m.valueType === "BOOL") return typeof value === "boolean" ? null : "attribute_value";
  if (m.valueType === "ENUM") return typeof value === "string" && choices.includes(value) ? null : "attribute_value";
  if (m.valueType === "REPEATED_ENUM") return Array.isArray(value) && value.every((v) => choices.includes(v)) ? null : "attribute_value";
  return urlOf(value) ? null : "attribute_url";
}

export function editProblem(input: FieldsInput, live: EditValues, meta: readonly AttributeMeta[]): EditProblem | null {
  const area = liveArea(live.serviceArea);
  if (input.hideAddress === true && !area?.places.length) return "area_needed";
  if (input.keepServiceAreas) {
    if (!input.keepServiceAreas.every((k) => area?.places.some((p) => areaMatches(p, k)))) return "area_unknown";
    const addressGone = input.hideAddress === true || (area?.businessType === "CUSTOMER_LOCATION_ONLY" && input.hideAddress !== false);
    if (addressGone && !input.keepServiceAreas.length) return "area_needed";
  }
  if (input.hideAddress === false && area?.businessType === "CUSTOMER_LOCATION_ONLY" && !input.address) return "address_empty";
  if (input.attributes) {
    if (live.attributes === undefined) return "attributes_unreadable";
    for (const [name, value] of Object.entries(input.attributes)) {
      const problem = attributeProblem(name, value, meta);
      if (problem) return problem;
    }
  }
  return null;
}

function areaKey(v: unknown): string {
  const area = liveArea(v);
  if (!area) return "";
  return [area.businessType, ...area.places.map((p) => p.placeId ?? p.placeName.toLowerCase()).sort()].join("|");
}

export function sameEditValue(field: EditableField, a: unknown, b: unknown): boolean {
  if (field === "serviceArea") return areaKey(a) === areaKey(b);
  return sameValue(field, a, b);
}

export function fieldDiffs(live: EditValues, wanted: EditValues): FieldDiff[] {
  return EDITABLE_FIELDS.filter((field) => field in wanted && !sameEditValue(field, live[field] ?? null, wanted[field] ?? null)).map((field) => ({ field, before: live[field] ?? null, after: wanted[field] ?? null }));
}

export function needsReverification(diffs: readonly FieldDiff[]): boolean {
  return diffs.some((d) => d.field === "title" || d.field === "address");
}

export function isProtectedField(field: EditableField): field is EditableField & ProtectedField {
  return (PROTECTED_FIELDS as readonly string[]).includes(field);
}

export function editLines(field: EditableField, value: unknown): string[] {
  if (field === "serviceArea") return liveArea(value)?.places.map((p) => p.placeName) ?? [];
  return displayLines(field, value);
}

function attributeText(a: Obj, label: string, words: { yes: string; no: string }): string {
  const values = Array.isArray(a.values) ? a.values.map((v) => (v === true ? words.yes : v === false ? words.no : String(v))) : [];
  const set = list(obj(a.repeatedEnumValue).setValues).map(String);
  const uris = list(a.uriValues).map((u) => String(obj(u).uri ?? ""));
  return `${label}: ${[...values, ...set, ...uris].join(", ")}`;
}

export function changedAttributeLines(before: unknown, after: unknown, labels: ReadonlyMap<string, string>, words = { yes: "true", no: "false" }): { before: string[]; after: string[] } {
  const a = attributeKeys(before);
  const b = attributeKeys(after);
  const changed = new Set([...a.keys(), ...b.keys()].filter((n) => a.get(n) !== b.get(n)));
  const lines = (raw: unknown) =>
    list(raw)
      .map(obj)
      .map((x) => ({ ...x, name: attributeId(String(x.name ?? "")) }))
      .filter((x) => changed.has(x.name))
      .sort((x, y) => x.name.localeCompare(y.name))
      .map((x) => attributeText(x, labels.get(x.name) ?? (typeof (x as Obj).displayName === "string" && (x as Obj).displayName ? String((x as Obj).displayName) : x.name.replace(/^attributes\//, "").replace(/_/g, " ")), words));
  return { before: lines(before), after: lines(after) };
}

export function isEditableField(v: unknown): v is EditableField {
  return typeof v === "string" && (EDITABLE_FIELDS as readonly string[]).includes(v);
}

export const FIELD_ATTR: Record<EditableField, string> = {
  title: "name",
  phone: "phone",
  website: "website",
  categories: "categories",
  description: "description",
  address: "address",
  serviceArea: "service-area",
  attributes: "attributes",
};
