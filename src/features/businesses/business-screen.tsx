import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { PageHeader } from "@/ui/app/page-header";
import Link from "@/ui/app/link";
import { currentScope, type Scope } from "@/features/team/scope";
import { freshHostedState } from "@/platform/hosted/account";

import { addressWith, BUSINESS_PARAM, type PageQuery } from "@/ui/app/business-address";
import { hasBusiness } from "./main-id";
import { requestedBusiness, scopedBusiness, type ScopedBusiness } from "./scoped-business";

export type BusinessScreen = { notice: ReactNode; business: null } | { notice: null; business: ScopedBusiness | null };

const WITHOUT_BUSINESS: BusinessScreen = { notice: null, business: null };

async function openedScreen(scope: Scope, pathname: string, query: PageQuery, asked: string | string[] | undefined): Promise<BusinessScreen> {
  const [found] = await Promise.all([requestedBusiness(scope, asked), freshHostedState()]);
  if (found.state === "refused") return { notice: <RefusedBusiness pathname={pathname} />, business: null };
  if (found.state === "none") return WITHOUT_BUSINESS;
  if (query[BUSINESS_PARAM] === undefined) redirect(addressWith(pathname, query, found.business.id));
  return { notice: null, business: found.business };
}

export async function startingScreen(pathname: string, query: PageQuery): Promise<BusinessScreen> {
  const scope = await currentScope();
  return scope ? openedScreen(scope, pathname, query, query[BUSINESS_PARAM]) : WITHOUT_BUSINESS;
}

export async function businessScreen(pathname: string, query: PageQuery, asked = query[BUSINESS_PARAM]): Promise<BusinessScreen> {
  const scope = await currentScope();
  if (!scope) return WITHOUT_BUSINESS;
  const screen = await openedScreen(scope, pathname, query, asked);
  const nothingToShow = !screen.notice && !screen.business && scope.profiles && (await hasBusiness(scope.accountId));
  return nothingToShow ? { notice: <NoBusinessYet />, business: null } : screen;
}

export async function itemScreen(pathname: string, query: PageQuery, businessOf: ((accountId: string) => Promise<string | null>) | null, instead = pathname): Promise<BusinessScreen> {
  const scope = businessOf ? await currentScope() : null;
  if (!businessOf || !scope) return businessScreen(pathname, query);
  const [business] = await Promise.all([businessOf(scope.accountId).then((id) => scopedBusiness(scope, id)), freshHostedState()]);
  if (!business) return { notice: <MissingItem pathname={instead} />, business: null };
  if (query[BUSINESS_PARAM] !== business.id) redirect(addressWith(pathname, query, business.id));
  return { notice: null, business };
}

async function MissingItem({ pathname }: { pathname: string }) {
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
