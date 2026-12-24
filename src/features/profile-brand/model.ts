import { validColor } from "@/features/agency/brand-model";

export const REFERENCES_MAX = 6;
export const IMAGE_STYLE_MAX = 300;

export type ProfileBrand = {
  logoUrl: string | null;
  color: string | null;
  accent: string | null;
  imageStyle: string | null;
  references: string[];
  onReports: boolean;
};

export const EMPTY_PROFILE_BRAND: ProfileBrand = { logoUrl: null, color: null, accent: null, imageStyle: null, references: [], onReports: false };

export type ProfileBrandInput = { color?: unknown; accent?: unknown; imageStyle?: unknown; onReports?: unknown };
export type ProfileBrandError = "color" | "accent";
export type ProfileBrandFields = Pick<ProfileBrand, "color" | "accent" | "imageStyle" | "onReports">;

const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function validateProfileBrand(input: ProfileBrandInput): { ok: true; fields: ProfileBrandFields } | { ok: false; field: ProfileBrandError } {
  const color = validColor(textOf(input.color));
  if (textOf(input.color) && !color) return { ok: false, field: "color" };
  const accent = validColor(textOf(input.accent));
  if (textOf(input.accent) && !accent) return { ok: false, field: "accent" };
  const imageStyle = [...textOf(input.imageStyle).replace(/\s+/g, " ")].slice(0, IMAGE_STYLE_MAX).join("") || null;
  return { ok: true, fields: { color, accent, imageStyle, onReports: input.onReports === true || input.onReports === "on" } };
}

export function readReferences(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.startsWith("/api/uploads/")).slice(0, REFERENCES_MAX) : [];
  } catch {
    return [];
  }
}

export function isStarted(brand: ProfileBrand | null): brand is ProfileBrand {
  return Boolean(brand && (brand.logoUrl || brand.color || brand.accent || brand.imageStyle || brand.references.length));
}

export function showsOnReports(brand: Pick<ProfileBrand, "logoUrl" | "color" | "onReports"> | null): boolean {
  return Boolean(brand?.onReports && (brand.logoUrl || brand.color));
}
