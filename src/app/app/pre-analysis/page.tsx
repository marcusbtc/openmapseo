import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { userIsAdmin } from "@/features/admin/admin-access";

import { PreAnalysisPanel } from "@/features/pre-analysis/panel";
import { depthPrices } from "@/features/pre-analysis/price";
import { primaryPlaceId } from "@/features/pre-analysis/store";
import "@/features/pre-analysis/pre-analysis.css";
import { clientGuard } from "@/features/team/guard";
import { context } from "@/platform/app-context";
import { PageHeader } from "@/ui/app/page-header";

export const maxDuration = 120;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("pre")) } };
}

export default async function PreAnalysisPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [t, admin, c] = await Promise.all([getTranslations("app.pre"), userIsAdmin(), context()]);
  const placeId = c.accountId ? await primaryPlaceId(c.accountId) : null;
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <PreAnalysisPanel canPair={admin} prices={depthPrices()} defaultPlaceId={placeId} />
    </div>
  );
}
