import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { activeBusinessPlace } from "@/features/businesses/region-store";
import { ticketKey } from "@/features/extension/ticket";
import { readBalance } from "@/features/leads/run";
import { businessSearchPrice } from "@/features/pre-analysis/business-search";
import { countryOptions } from "@/features/pre-analysis/countries";
import { PreAnalysisPanel } from "@/features/pre-analysis/panel";
import { depthPrices } from "@/features/pre-analysis/price";
import { searchPlace } from "@/features/pre-analysis/search-place";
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

export default async function PreAnalysisPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [t, c, locale, address] = await Promise.all([getTranslations("app.pre"), context(), getLocale(), searchParams]);
  const [placeId, business, balance] = c.accountId ? await Promise.all([primaryPlaceId(c.accountId), activeBusinessPlace(c.accountId), readBalance(c.accountId)]) : [null, null, undefined];
  const startKey = c.accountId ? await ticketKey(c.accountId, address) : null;
  const mapsKey = process.env.GOOGLE_MAPS_BROWSER_KEY?.trim();
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <PreAnalysisPanel
        startKey={startKey}
        prices={depthPrices()}
        searchPrice={businessSearchPrice()}
        searchDefaults={{ ...searchPlace(business, locale), countries: countryOptions(locale) }}
        defaultPlaceId={placeId}
        balance={balance}
        googleMap={mapsKey ? { key: mapsKey, language: locale } : null}
      />
    </div>
  );
}
