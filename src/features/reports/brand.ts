import "server-only";

import { readSavedBrand } from "@/features/agency/brand";
import { absoluteLogo, type SavedBrand } from "@/features/agency/brand-model";
import { generalConfig, publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { clientBrandOf, normalizeBrand, type ClientBrand, type ReportBrand } from "./brand-base";
import { reportTranslator } from "./copy";
import type { ReportLanguage } from "./report-period";

async function brandFrom(accountId: string, agency: SavedBrand | null): Promise<ReportBrand> {
  const overall = await generalConfig();
  if (agency) {
    const base = agency.logoUrl ? await publicUrl() : "";
    const contact = [agency.site?.replace(/^https?:\/\//, ""), agency.email, agency.telefone].filter(Boolean).join(" · ");
    return normalizeBrand(
      { name: agency.nome, color: agency.cor, logoUrl: absoluteLogo(agency.logoUrl, base), footer: agency.rodape || contact || null },
      overall.systemName,
    );
  }
  const account = await db.account.findUnique({ where: { id: accountId }, select: { name: true } });
  const name = account?.name && !account.name.includes("@") ? account.name : undefined;
  return normalizeBrand({ name }, overall.systemName);
}

export async function reportBrand(accountId: string): Promise<ReportBrand> {
  return brandFrom(accountId, await readSavedBrand(accountId));
}

export async function clientBrand(accountId: string, snapshot: ReportBrand | null = null): Promise<ClientBrand> {
  const agency = await readSavedBrand(accountId);
  const hideProduct = agency?.ocultarOpenMap ?? false;
  if (snapshot && !hideProduct) return clientBrandOf(snapshot, snapshot, false);
  return clientBrandOf(snapshot, await brandFrom(accountId, agency), hideProduct);
}

export async function documentBrand(accountId: string, language: ReportLanguage = "en"): Promise<{ name: string; footer: string | null; credit: string | null }> {
  const brand = await clientBrand(accountId);
  return { name: brand.name, footer: brand.footer, credit: brand.showProduct ? reportTranslator(language)("madeWith") : null };
}
