import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { clientGuard } from "@/features/team/guard";
import { leadsSearchCost } from "@/features/billing/credits/debit";
import { searchEnabled, readBalance, listSearches } from "@/features/leads/run";
import { requireUser } from "@/platform/auth/session";
import { activeBusinessPlace } from "@/features/businesses/region-store";
import { leadDefaults } from "@/features/leads/defaults";

import { LeadsPanel } from "@/features/leads/panel";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/leads/leads.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("leads")) } };
}

export default async function LeadsPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const user = await requireUser();
  const [t, history, balance, business, locale] = await Promise.all([getTranslations("app.leads"), listSearches(user.accountId), readBalance(user.accountId), activeBusinessPlace(user.accountId), getLocale()]);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <LeadsPanel initialBalance={balance} history={history} custo={leadsSearchCost()} enabled={searchEnabled()} defaults={leadDefaults(business, locale)} />
    </div>
  );
}
