import "server-only";

import { db } from "@/platform/db/db";
import { readBrand } from "@/features/reports/brand/brand-base";
import { clientBrand } from "@/features/reports/brand/brand";
import { isLanguage, type ReportLanguage } from "@/features/reports/monthly/report-period";
import { readData } from "@/features/reports/report-data";
import { hidesNext, withoutOtherBusinesses } from "@/features/reports/shared-report/client-view";
import { isShareToken } from "@/features/reports/shared-report/share-token";

export async function reportByToken(token: string) {
  if (!isShareToken(token)) return null;
  const rel = await db.clientReport.findUnique({ where: { token } });
  if (!rel) return null;
  const stored = readData(rel.dataJson);
  if (!stored) return null;
  const language: ReportLanguage = isLanguage(rel.language) ? rel.language : "en";
  const brand = await clientBrand(rel.accountId, readBrand(rel.brandJson, stored.client.name), rel.profileId);
  const [data, hideNext] = await Promise.all([withoutOtherBusinesses(rel, stored), hidesNext(rel)]);
  return { rel, dados: data, hideNext, language, brand };
}
