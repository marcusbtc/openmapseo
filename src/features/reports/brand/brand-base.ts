import { contrast, hexParaRgb } from "@/ui/accessible-color";

export type ReportBrand = {
  name: string;
  color: string;
  logoUrl: string | null;
  footer: string | null;
  logoName?: string;
};

export type ClientBrand = ReportBrand & { showProduct: boolean };

export function clientBrandOf(snapshot: ReportBrand | null, live: ReportBrand, hideProduct: boolean): ClientBrand {
  if (hideProduct || !snapshot) return { ...live, showProduct: !hideProduct };
  return { ...snapshot, showProduct: true };
}

export function emailSignature(brand: ClientBrand): string | undefined {
  return brand.showProduct ? undefined : brand.name;
}

const DEFAULT_COLOR = "#D1E231";

export function normalizeBrand(m: Partial<ReportBrand> & { name?: string | null }, defaultName: string): ReportBrand {
  const name = m.name?.trim() || defaultName;
  const color = m.color && hexParaRgb(m.color) && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color.toUpperCase() : DEFAULT_COLOR;
  const logoUrl = typeof m.logoUrl === "string" && /^https:\/\/\S+$/i.test(m.logoUrl) ? m.logoUrl : null;
  const footer = m.footer?.trim() || null;
  const logoName = logoUrl ? m.logoName?.trim().slice(0, 120) : undefined;
  return { name: name.slice(0, 80), color, logoUrl, footer: footer ? footer.slice(0, 200) : null, ...(logoName ? { logoName } : {}) };
}

export function textColor(background: string): string {
  return contrast(background, "#FFFFFF") >= contrast(background, "#1A1A1A") ? "#FFFFFF" : "#1A1A1A";
}

export function readBrand(json: string, defaultName: string): ReportBrand {
  try {
    return normalizeBrand(JSON.parse(json) as Partial<ReportBrand>, defaultName);
  } catch {
    return normalizeBrand({}, defaultName);
  }
}
