import { screenTitle } from "@/demo/health";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { leadsSearchCost } from "@/features/billing/credits/debit";
import { readBalance } from "@/features/gbp/balance";
import { searchEnabled, listSearches, openList } from "@/features/leads/run";
import { requireUser } from "@/platform/auth/session";
import { startingScreen } from "@/features/businesses/business-screen";
import { businessPlace } from "@/features/businesses/region-store";
import { leadDefaults } from "@/features/leads/defaults";

import { LeadsPanel } from "@/features/leads/panel";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/leads/leads.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("leads")) } };
}

const readField = (value: string | string[] | undefined) => (typeof value === "string" ? value.trim().slice(0, 80) : "");

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const query = await searchParams;
  const screen = await startingScreen("/app/leads", query);
  if (screen.notice) return screen.notice;
  const { list, term, city } = query;
  const listId = typeof list === "string" && list.length <= 40 ? list : null;
  const [t, history, balance, business, locale, initialList] = await Promise.all([
    getTranslations("app.leads"),
    listSearches(user.accountId),
    readBalance(user.accountId),
    businessPlace(user.accountId, screen.business?.id ?? null),
    getLocale(),
    listId ? openList(user.accountId, listId) : Promise.resolve(null),
  ]);
  const fromBusiness = leadDefaults(business, locale);
  const defaults = { ...fromBusiness, term: readField(term), city: readField(city) || fromBusiness.city };
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <LeadsPanel initialBalance={balance} history={history} custo={leadsSearchCost()} enabled={searchEnabled()} defaults={defaults} initialList={initialList} />
    </div>
  );
}
