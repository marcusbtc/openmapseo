import "server-only";

import { db } from "@/platform/db/db";

import { type SavedBrand } from "./brand-model";


export async function readSavedBrand(accountId: string): Promise<SavedBrand | null> {
  const m = await db.agencyBrand.findUnique({ where: { accountId } });
  if (!m) return null;
  return { nome: m.name, logoUrl: m.logoUrl, cor: m.color, site: m.site, email: m.email, telefone: m.phone, rodape: m.footer, ocultarOpenMap: m.hideOpenMap };
}

export async function storeBrand(accountId: string, data: SavedBrand): Promise<void> {
  const row = { name: data.nome, logoUrl: data.logoUrl, color: data.cor, site: data.site, email: data.email, phone: data.telefone, footer: data.rodape, hideOpenMap: data.ocultarOpenMap };
  await db.agencyBrand.upsert({ where: { accountId }, create: { accountId, ...row }, update: row });
}
