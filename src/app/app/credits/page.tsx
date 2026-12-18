import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { screenTitle } from "@/demo/health";
import { readCreditFilter } from "@/features/credit-history/model";
import { CREDITS_PATH, CreditHistoryScreen } from "@/features/credit-history/screen";
import { routeGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("credits")) }, robots: { index: false, follow: false } };
}

export default async function CreditsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const blocked = await routeGuard(CREDITS_PATH);
  if (blocked) return blocked;
  const scope = await currentScope();
  if (!scope) redirect("/login");
  const filter = readCreditFilter(await searchParams);
  return (
    <div className="oml-page">
      <CreditHistoryScreen accountId={scope.accountId} filter={filter} />
    </div>
  );
}
