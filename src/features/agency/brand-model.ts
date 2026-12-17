import { contrast, accessibleColor, hexParaRgb } from "@/ui/accessible-color";

export const DEFAULT_COLOR = "#1F6FEB";
export const DEFAULT_NAME = "Open Map SEO";

export type SavedBrand = {
  nome: string;
  logoUrl: string | null;
  cor: string;
  site: string | null;
  email: string | null;
  telefone: string | null;
  rodape: string | null;
  ocultarOpenMap: boolean;
};

export type ReportBrand = {
  nome: string;
  logoUrl: string | null;
  cor: string;
  colorOnWhite: string;
  textOnColor: string;
  site: string | null;
  email: string | null;
  telefone: string | null;
  rodape: string;
  showOpenMap: boolean;
  defaultValue: boolean;
};

const clean = (v: string | null | undefined, max: number) => {
  const t = (v ?? "").trim().slice(0, max);
  return t.length ? t : null;
};

export function validColor(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(t) && hexParaRgb(t) ? t.toUpperCase() : null;
}

export function validSite(v: string | null | undefined): string | null {
  const t = clean(v, 200);
  if (!t) return null;
  const withSchema = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withSchema);
    if (!u.hostname.includes(".") || /\s/.test(t)) return null;
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export type BrandInput = { nome?: unknown; cor?: unknown; site?: unknown; email?: unknown; telefone?: unknown; rodape?: unknown; ocultarOpenMap?: unknown };

export type BrandError = "nome" | "cor" | "site" | "email";

export function validateBrand(e: BrandInput): { ok: true; dados: Omit<SavedBrand, "logoUrl"> } | { ok: false; campo: BrandError } {
  const name = clean(typeof e.nome === "string" ? e.nome : null, 80);
  if (!name || name.length < 2) return { ok: false, campo: "nome" };
  const color = validColor(typeof e.cor === "string" ? e.cor : null);
  if (!color) return { ok: false, campo: "cor" };
  const rawSite = typeof e.site === "string" ? e.site : "";
  const site = validSite(rawSite);
  if (rawSite.trim() && !site) return { ok: false, campo: "site" };
  const email = clean(typeof e.email === "string" ? e.email.toLowerCase() : null, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, campo: "email" };
  return {
    ok: true,
    dados: {
      nome: name,
      cor: color,
      site,
      email,
      telefone: clean(typeof e.telefone === "string" ? e.telefone : null, 40),
      rodape: clean(typeof e.rodape === "string" ? e.rodape : null, 200),
      ocultarOpenMap: e.ocultarOpenMap === true || e.ocultarOpenMap === "on" || e.ocultarOpenMap === "true",
    },
  };
}

export function brandForReport(saved: SavedBrand | null, accountName: string | null): ReportBrand {
  const name = saved?.nome || accountName?.trim() || DEFAULT_NAME;
  const color = validColor(saved?.cor) ?? DEFAULT_COLOR;
  const adjustment = accessibleColor(color, "#FFFFFF", { fallback: DEFAULT_COLOR });
  const site = saved?.site ?? null;
  const email = saved?.email ?? null;
  const phone = saved?.telefone ?? null;
  const contact = [name, site?.replace(/^https?:\/\//, ""), email, phone].filter(Boolean).join(" · ");
  return {
    nome: name,
    logoUrl: saved?.logoUrl ?? null,
    cor: color,
    colorOnWhite: adjustment.cor,
    textOnColor: contrast(color, "#FFFFFF") >= contrast(color, "#111111") ? "#FFFFFF" : "#111111",
    site,
    email,
    telefone: phone,
    rodape: saved?.rodape || contact,
    showOpenMap: !(saved?.ocultarOpenMap ?? false),
    defaultValue: !saved,
  };
}

export function absoluteLogo(logoUrl: string | null, base: string): string | null {
  if (!logoUrl) return null;
  if (/^https:\/\//i.test(logoUrl)) return logoUrl;
  if (!logoUrl.startsWith("/") || logoUrl.startsWith("//")) return null;
  const url = `${base.replace(/\/+$/, "")}${logoUrl}`;
  return /^https:\/\//i.test(url) ? url : null;
}
