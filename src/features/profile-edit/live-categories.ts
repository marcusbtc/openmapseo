import type { CategoryRef } from "./model";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

export type LiveCategories = { primary: CategoryRef | null; additional: CategoryRef[] };

function liveCategory(v: unknown): CategoryRef | null {
  const c = obj(v);
  return typeof c.name === "string" ? { name: c.name, displayName: typeof c.displayName === "string" ? c.displayName : null } : null;
}

export function liveCategories(v: unknown): LiveCategories {
  const c = obj(v);
  const additional = Array.isArray(c.additionalCategories) ? c.additionalCategories : [];
  return { primary: liveCategory(c.primaryCategory), additional: additional.map(liveCategory).filter((x) => x !== null) };
}

export function categoryLabel(c: CategoryRef): string {
  return c.displayName ?? c.name.replace(/^categories\/gcid:/, "").replace(/_/g, " ");
}
