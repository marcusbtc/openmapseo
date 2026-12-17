export const PROTECTED_FIELDS = ["title", "categories", "phone", "website", "address", "hours", "description", "openStatus", "attributes"] as const;
export type ProtectedField = (typeof PROTECTED_FIELDS)[number];

export type FieldValues = Partial<Record<ProtectedField, unknown>>;

export const LIVE_READ_MASK = ["name", "title", "phoneNumbers", "websiteUri", "storefrontAddress", "categories", "regularHours", "profile", "openInfo", "metadata"].join(",");

const UPDATE_MASK: Record<Exclude<ProtectedField, "attributes">, string> = {
  title: "title",
  categories: "categories",
  phone: "phoneNumbers",
  website: "websiteUri",
  address: "storefrontAddress",
  hours: "regularHours",
  description: "profile.description",
  openStatus: "openInfo.status",
};

const MASK_ROOTS: Record<string, ProtectedField> = {
  title: "title",
  categories: "categories",
  phoneNumbers: "phone",
  websiteUri: "website",
  storefrontAddress: "address",
  regularHours: "hours",
  profile: "description",
  openInfo: "openStatus",
  attributes: "attributes",
};

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const squash = (v: string) => v.replace(/\s+/g, " ").trim();

function category(v: unknown): { name: string; displayName: string | null } | null {
  const c = obj(v);
  const name = str(c.name);
  return name ? { name, displayName: str(c.displayName) } : null;
}

function readCategories(v: unknown): unknown {
  const c = obj(v);
  const primary = category(c.primaryCategory);
  const additional = list(c.additionalCategories).map(category).filter((x) => x !== null);
  return primary || additional.length ? { primaryCategory: primary, additionalCategories: additional } : null;
}

function readPhones(v: unknown): unknown {
  const p = obj(v);
  const primary = str(p.primaryPhone);
  const additional = list(p.additionalPhones).map(str).filter((x): x is string => x !== null);
  return primary || additional.length ? { primaryPhone: primary, additionalPhones: additional } : null;
}

function time(v: unknown): Obj {
  const t = obj(v);
  const out: Obj = {};
  if (typeof t.hours === "number" && t.hours) out.hours = t.hours;
  if (typeof t.minutes === "number" && t.minutes) out.minutes = t.minutes;
  return out;
}

function readHours(v: unknown): unknown {
  const periods = list(obj(v).periods)
    .map(obj)
    .filter((p) => typeof p.openDay === "string")
    .map((p) => ({ openDay: p.openDay, openTime: time(p.openTime), closeDay: typeof p.closeDay === "string" ? p.closeDay : p.openDay, closeTime: time(p.closeTime) }));
  return periods.length ? { periods } : null;
}

function readAddress(v: unknown): unknown {
  const a = obj(v);
  const lines = list(a.addressLines).map(str).filter((x): x is string => x !== null);
  const out: Obj = {};
  for (const key of ["regionCode", "languageCode", "postalCode", "administrativeArea", "locality", "sublocality"]) {
    const value = str(a[key]);
    if (value) out[key] = value;
  }
  if (lines.length) out.addressLines = lines;
  return Object.keys(out).some((k) => k !== "regionCode" && k !== "languageCode") ? out : null;
}

function readAttribute(v: unknown): Obj | null {
  const a = obj(v);
  const name = str(a.name);
  if (!name) return null;
  const out: Obj = { name };
  if (Array.isArray(a.values)) out.values = a.values;
  if (a.repeatedEnumValue && typeof a.repeatedEnumValue === "object") {
    const r = obj(a.repeatedEnumValue);
    out.repeatedEnumValue = { setValues: list(r.setValues).filter((x) => typeof x === "string"), unsetValues: list(r.unsetValues).filter((x) => typeof x === "string") };
  }
  if (Array.isArray(a.uriValues)) out.uriValues = list(a.uriValues).map((u) => ({ uri: str(obj(u).uri) ?? "" }));
  return out;
}

export function readAttributes(raw: unknown): unknown {
  const items = list(obj(raw).attributes)
    .map(readAttribute)
    .filter((x): x is Obj => x !== null)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return items.length ? items : null;
}

export function readFieldValues(location: unknown): FieldValues {
  const l = obj(location);
  return {
    title: str(l.title),
    categories: readCategories(l.categories),
    phone: readPhones(l.phoneNumbers),
    website: str(l.websiteUri),
    address: readAddress(l.storefrontAddress),
    hours: readHours(l.regularHours),
    description: str(obj(l.profile).description),
    openStatus: str(obj(l.openInfo).status),
  };
}

export function maskFields(mask: unknown): ProtectedField[] {
  if (typeof mask !== "string") return [];
  const fields = new Set<ProtectedField>();
  for (const part of mask.split(",")) {
    const root = part.trim().split(".")[0] ?? "";
    const field = MASK_ROOTS[root];
    if (field) fields.add(field);
  }
  return PROTECTED_FIELDS.filter((f) => fields.has(f));
}

function hhmm(t: unknown): string {
  const o = obj(t);
  const h = typeof o.hours === "number" ? o.hours : 0;
  const m = typeof o.minutes === "number" ? o.minutes : 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export type HourLine = { day: (typeof DAYS)[number]; opens: string; closes: string };

export function hourLines(raw: unknown): HourLine[] {
  return list(obj(raw).periods)
    .map(obj)
    .filter((p): p is Obj & { openDay: (typeof DAYS)[number] } => (DAYS as readonly unknown[]).includes(p.openDay))
    .map((p) => ({ day: p.openDay, opens: hhmm(p.openTime), closes: hhmm(p.closeTime) === "00:00" && p.closeDay !== p.openDay ? "24:00" : hhmm(p.closeTime) }))
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.opens.localeCompare(b.opens) || a.closes.localeCompare(b.closes));
}

function attributeLine(a: Obj): string {
  const label = String(a.name).replace(/^.*attributes\//, "").replace(/_/g, " ");
  if (Array.isArray(a.values)) return `${label}: ${a.values.map((v) => String(v)).join(", ")}`;
  if (a.repeatedEnumValue) {
    const r = obj(a.repeatedEnumValue);
    return `${label}: ${list(r.setValues).join(", ")}${list(r.unsetValues).length ? ` / -${list(r.unsetValues).join(", -")}` : ""}`;
  }
  if (Array.isArray(a.uriValues)) return `${label}: ${a.uriValues.map((u) => String(obj(u).uri ?? "")).join(", ")}`;
  return label;
}

export function attributeKeys(raw: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of list(raw).map(obj)) {
    if (typeof a.name !== "string") continue;
    const { name, ...rest } = a;
    out.set(name.replace(/^.*attributes\//, "attributes/"), JSON.stringify(rest));
  }
  return out;
}

export function fieldKey(field: ProtectedField, raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  switch (field) {
    case "title":
    case "description":
      return typeof raw === "string" ? squash(raw) : "";
    case "website":
      return typeof raw === "string" ? squash(raw).toLowerCase().replace(/\/+$/, "") : "";
    case "openStatus":
      return typeof raw === "string" ? raw.trim().toUpperCase() : "";
    case "phone": {
      const p = obj(raw);
      const digits = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "") : "");
      return [digits(p.primaryPhone), ...list(p.additionalPhones).map(digits).sort()].join("|");
    }
    case "categories": {
      const c = obj(raw);
      const name = (v: unknown) => String(obj(v).name ?? "");
      return [name(c.primaryCategory), ...list(c.additionalCategories).map(name).sort()].join("|");
    }
    case "address": {
      const a = obj(raw);
      const part = (k: string) => squash(String(a[k] ?? "")).toLowerCase();
      return [list(a.addressLines).map((l) => squash(String(l)).toLowerCase()).join("/"), part("sublocality"), part("locality"), part("administrativeArea"), part("postalCode").replace(/\W/g, ""), part("regionCode")].join("|");
    }
    case "hours":
      return hourLines(raw)
        .map((h) => `${h.day} ${h.opens}-${h.closes}`)
        .join(";");
    case "attributes":
      return [...attributeKeys(raw).entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join(";");
  }
}

export function sameValue(field: ProtectedField, a: unknown, b: unknown): boolean {
  return fieldKey(field, a) === fieldKey(field, b);
}

export function displayLines(field: ProtectedField, raw: unknown): string[] {
  if (raw === null || raw === undefined) return [];
  switch (field) {
    case "title":
    case "description":
    case "website":
    case "openStatus":
      return typeof raw === "string" && raw.trim() ? [raw.trim()] : [];
    case "phone": {
      const p = obj(raw);
      return [str(p.primaryPhone), ...list(p.additionalPhones).map(str)].filter((x): x is string => x !== null);
    }
    case "categories": {
      const c = obj(raw);
      const label = (v: unknown) => str(obj(v).displayName) ?? str(obj(v).name);
      return [label(c.primaryCategory), ...list(c.additionalCategories).map(label)].filter((x): x is string => x !== null);
    }
    case "address": {
      const a = obj(raw);
      const parts = [...list(a.addressLines).map(str), str(a.sublocality), str(a.locality), str(a.administrativeArea), str(a.postalCode)].filter((x): x is string => x !== null);
      return parts.length ? [parts.join(", ")] : [];
    }
    case "hours":
      return hourLines(raw).map((h) => `${h.day} ${h.opens}-${h.closes}`);
    case "attributes":
      return list(raw).map(obj).map(attributeLine);
  }
}

export type LocationPatch = { mask: string; body: Obj };

export function locationPatch(field: Exclude<ProtectedField, "attributes">, raw: unknown): LocationPatch {
  const mask = UPDATE_MASK[field];
  if (raw === null || raw === undefined) return { mask, body: {} };
  switch (field) {
    case "title":
      return { mask, body: { title: raw } };
    case "website":
      return { mask, body: { websiteUri: raw } };
    case "description":
      return { mask, body: { profile: { description: raw } } };
    case "openStatus":
      return { mask, body: { openInfo: { status: raw } } };
    case "phone": {
      const p = obj(raw);
      return { mask, body: { phoneNumbers: { ...(p.primaryPhone ? { primaryPhone: p.primaryPhone } : {}), additionalPhones: list(p.additionalPhones) } } };
    }
    case "categories": {
      const c = obj(raw);
      const ref = (v: unknown) => ({ name: String(obj(v).name ?? "") });
      return { mask, body: { categories: { ...(c.primaryCategory ? { primaryCategory: ref(c.primaryCategory) } : {}), additionalCategories: list(c.additionalCategories).map(ref) } } };
    }
    case "address":
      return { mask, body: { storefrontAddress: raw } };
    case "hours":
      return { mask, body: { regularHours: raw } };
  }
}

export function attributesPatch(location: string, approved: unknown, live: unknown): { mask: string; body: Obj } | null {
  const before = attributeKeys(approved);
  const now = attributeKeys(live);
  const names = [...new Set([...before.keys(), ...now.keys()])].filter((n) => before.get(n) !== now.get(n)).sort();
  if (!names.length) return null;
  const wanted = new Set(names);
  const attributes = list(approved)
    .map(obj)
    .filter((a) => typeof a.name === "string" && wanted.has(String(a.name).replace(/^.*attributes\//, "attributes/")))
    .map((a) => ({ ...a, name: String(a.name).replace(/^.*attributes\//, "attributes/") }));
  return { mask: names.join(","), body: { name: `${location}/attributes`, attributes } };
}
