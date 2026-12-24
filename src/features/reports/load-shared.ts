import "server-only";

import { db } from "@/platform/db/db";
import { readBrand } from "@/features/reports/brand-base";
import { clientBrand } from "@/features/reports/brand";
import { isLanguage, type ReportLanguage } from "@/features/reports/report-period";
import { readData } from "@/features/reports/report-data";
import { isShareToken } from "@/features/reports/share-token";

export async function reportByToken(token: string) {
  if (!isShareToken(token)) return null;
  const rel = await db.clientReport.findUnique({ where: { token } });
  if (!rel) return null;
  const data = readData(rel.dataJson);
  if (!data) return null;
  const language: ReportLanguage = isLanguage(rel.language) ? rel.language : "en";
  return { rel, dados: data, idioma: language, marca: await clientBrand(rel.accountId, readBrand(rel.brandJson, data.client.name), rel.profileId) };
}
