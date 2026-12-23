import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { userIsAdmin } from "@/features/admin/admin-access";
import { activeBusinessPlace } from "@/features/businesses/region-store";
import { leadDefaults } from "@/features/leads/defaults";
import { COUNTRIES } from "@/features/leads/maps";
import { readBalance } from "@/features/leads/run";
import { businessSearchPrice } from "@/features/pre-analysis/business-search";
import { PreAnalysisPanel } from "@/features/pre-analysis/panel";
import { depthPrices } from "@/features/pre-analysis/price";
import { primaryPlaceId } from "@/features/pre-analysis/store";
import "@/features/grid/grid.css";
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
  const [t, admin, c, locale] = await Promise.all([getTranslations("app.pre"), userIsAdmin(), context(), getLocale()]);
  const [placeId, business, balance] = c.accountId ? await Promise.all([primaryPlaceId(c.accountId), activeBusinessPlace(c.accountId), readBalance(c.accountId)]) : [null, null, undefined];
  const mapsKey = process.env.GOOGLE_MAPS_BROWSER_KEY?.trim();
  const defaults = leadDefaults(business, locale);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <PreAnalysisPanel
        canPair={admin}
        prices={depthPrices()}
        searchPrice={businessSearchPrice()}
        searchDefaults={{ ...defaults, countries: COUNTRIES.map((country) => country.id) }}
        defaultPlaceId={placeId}
        balance={balance}
        googleMap={mapsKey ? { key: mapsKey, language: locale } : null}
      />
    </div>
  );
}
