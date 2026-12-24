import "server-only";

import { readSavedBrand } from "@/features/agency/brand";
import { absoluteLogo, type SavedBrand } from "@/features/agency/brand-model";
import { reportProfileBrand } from "@/features/profile-brand/store";
import { generalConfig, publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { clientBrandOf, normalizeBrand, type ClientBrand, type ReportBrand } from "./brand-base";
import { reportTranslator } from "../copy";
import type { ReportLanguage } from "../monthly/report-period";

async function agencyReportBrand(accountId: string, agency: SavedBrand | null, base: string): Promise<ReportBrand> {
  const overall = await generalConfig();
  if (agency) {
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

async function brandFrom(accountId: string, agency: SavedBrand | null, profileId: string | null): Promise<ReportBrand> {
  const client = profileId ? await reportProfileBrand(accountId, profileId) : null;
  const base = agency?.logoUrl || client?.logoUrl ? await publicUrl() : "";
  const brand = await agencyReportBrand(accountId, agency, base);
  if (!client) return brand;
  const logoUrl = absoluteLogo(client.logoUrl, base);
  return normalizeBrand({ ...brand, color: client.color ?? brand.color, ...(logoUrl ? { logoUrl, logoName: client.name } : {}) }, brand.name);
}

export async function reportBrand(accountId: string, profileId: string | null = null): Promise<ReportBrand> {
  return brandFrom(accountId, await readSavedBrand(accountId), profileId);
}

export async function clientBrand(accountId: string, snapshot: ReportBrand | null = null, profileId: string | null = null): Promise<ClientBrand> {
  const agency = await readSavedBrand(accountId);
  const hideProduct = agency?.ocultarOpenMap ?? false;
  if (snapshot && !hideProduct) return clientBrandOf(snapshot, snapshot, false);
  return clientBrandOf(snapshot, await brandFrom(accountId, agency, profileId), hideProduct);
}

export async function documentBrand(accountId: string, language: ReportLanguage = "en"): Promise<{ name: string; footer: string | null; credit: string | null }> {
  const brand = await clientBrand(accountId);
  return { name: brand.name, footer: brand.footer, credit: brand.showProduct ? reportTranslator(language)("madeWith") : null };
}
