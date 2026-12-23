import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageHeader } from "@/ui/app/page-header";
import Link from "@/ui/app/link";
import { currentScope } from "@/features/team/scope";

import { addressWith, BUSINESS_PARAM, type PageQuery } from "./address";
import { mainBusinessId } from "./main-id";
import { requestedBusiness, scopedBusiness, type ScopedBusiness } from "./scoped-business";

export type BusinessScreen = { notice: ReactNode; business: null } | { notice: null; business: ScopedBusiness | null };

export async function businessScreen(pathname: string, query: PageQuery, asked = query[BUSINESS_PARAM]): Promise<BusinessScreen> {
  const scope = await currentScope();
  if (!scope) return { notice: null, business: null };
  const found = await requestedBusiness(scope, asked);
  if (found.state === "found") {
    if (query[BUSINESS_PARAM] === undefined) redirect(addressWith(pathname, query, found.business.id));
    return { notice: null, business: found.business };
  }
  if (found.state === "refused") return { notice: <RefusedBusiness pathname={pathname} />, business: null };
  if (scope.perfis && (await mainBusinessId(scope.accountId))) return { notice: <NoBusinessYet />, business: null };
  return { notice: null, business: null };
}

export async function itemScreen(pathname: string, query: PageQuery, businessOf: ((accountId: string) => Promise<string | null>) | null, instead = pathname): Promise<BusinessScreen> {
  const scope = businessOf ? await currentScope() : null;
  if (!businessOf || !scope) return businessScreen(pathname, query);
  const business = await scopedBusiness(scope, await businessOf(scope.accountId));
  if (!business) return { notice: <MissingItem pathname={instead} />, business: null };
  if (query[BUSINESS_PARAM] !== business.id) redirect(addressWith(pathname, query, business.id));
  return { notice: null, business };
}

export async function MissingItem({ pathname }: { pathname: string }) {
  const t = await getTranslations("app.business");
  return (
    <div className="oml-page" data-business="missing">
      <PageHeader title={t("missingTitle")} lede={t("missingText")}>
        <Link className="oml-btn" href={pathname}>
          {t("openPage")}
        </Link>
      </PageHeader>
    </div>
  );
}

async function RefusedBusiness({ pathname }: { pathname: string }) {
  const t = await getTranslations("app.business");
  return (
    <div className="oml-page" data-business="refused">
      <PageHeader title={t("refusedTitle")} lede={t("refusedText")}>
        <Link className="oml-btn" href={pathname}>
          {t("openMine")}
        </Link>
      </PageHeader>
    </div>
  );
}

async function NoBusinessYet() {
  const [t, team] = await Promise.all([getTranslations("app.business"), getTranslations("app.equipe")]);
  return (
    <div className="oml-page" data-business="none">
      <PageHeader title={t("noneTitle")} lede={team("outNone")} />
    </div>
  );
}
