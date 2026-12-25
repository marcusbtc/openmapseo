import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { SearchCompetitors, type SearchTexts } from "@/features/competitors/search";
import { KeywordGap } from "@/features/competitors/gap-view";
import { CompetitorsScreen } from "@/features/competitors/screen";
import type { Translate } from "@/features/health/types";
import { readCompetitorsState } from "@/features/competitors/store";
import { readGapState } from "@/features/competitors/gap-store";
import { screenTitle } from "@/demo/health";

import "@/features/competitors/competitors.css";
import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { can } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("competitors")) } };
}

function searchTexts(t: Translate, price: number, balance: number, alreadySearched: boolean): SearchTexts {
  return {
    button: t(alreadySearched ? "refresh" : "search"),
    searching: t("searching"),
    cost: t("cost", { n: price }),
    balance: t("balance", { balance }),
    topUp: t("topUp"),
    addCredits: t("addCredits"),
    done: t("done", { total: "{total}" }),
    repeated: t("repeated"),
    balanceError: t("errBalance", { price: "{price}", balance: "{balance}" }),
    searchError: t("errSearch"),
    emptyError: t("errEmpty"),
    missingError: t("errMissing"),
    otherError: t("errOther"),
  };
}

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/competitors", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [tt, locale] = await Promise.all([getTranslations("app.competitors"), getLocale()]);
  const t = tt as unknown as Translate;

  const state = await readCompetitorsState(scope.accountId, screen.business?.id ?? null);
  if (!state.alvo) {
    return (
      <div className="oml-page cc">
        <PageHeader title={t("title")} lede={t("lede")}>
          <BusinessSelect />
        </PageHeader>
        <section className="oml-empty">
          <p className="oml-p">{t("noProfileText")}</p>
          <Link className="oml-btn" href="/app/profile">
            {t("noProfileAction")}
          </Link>
        </section>
      </div>
    );
  }

  const { alvo: target, balance, price, ultima: last } = state;
  const missing = !target.categoria?.trim() || !target.cidade?.trim();
  if (missing && !last) {
    return (
      <div className="oml-page cc">
        <PageHeader title={t("title")} lede={t("lede")}>
          <BusinessSelect />
        </PageHeader>
        <section className="oml-empty">
          <p className="oml-p">{t("missingText")}</p>
          <Link className="oml-btn" href="/app/profile">
            {t("missingAction")}
          </Link>
        </section>
      </div>
    );
  }

  const gap = last ? await readGapState(scope.accountId, target.id, target.site, last.leitura) : null;
  const canRun = can(scope.papel, "escrever");
  const button = canRun ? <SearchCompetitors key={target.id} profileId={target.id} t={searchTexts(t, price, balance, last !== null)} disabled={missing} lowBalance={balance < price} /> : null;

  if (!last) {
    return (
      <div className="oml-page cc">
        <PageHeader title={t("title")} lede={t("lede")}>
          <BusinessSelect />
        </PageHeader>
        <section className="oml-empty">
          <p className="oml-p">{t("emptyText", { term: target.categoria ?? "", city: target.cidade ?? "" })}</p>
          {button}
        </section>
      </div>
    );
  }

  const { leitura: reading, readAt } = last;
  const date = readAt ? dateFormatter(locale, { dateStyle: "medium" }).format(readAt) : null;
  const lede = (
    <>
      {reading.source === "exemplo" ? <span className="oml-chip cc-chip">{t("example")}</span> : null}
      {t("query", { term: reading.term, city: reading.city })}
      {date ? ` · ${t("readAt", { date })}` : null}
    </>
  );

  return (
    <div className="oml-page cc">
      <PageHeader title={t("title")} lede={lede}>
        <BusinessSelect />
        {button}
      </PageHeader>
      <CompetitorsScreen reading={reading} t={t} locale={locale} />
      {gap && (gap.available || gap.last) ? <KeywordGap key={target.id} profileId={canRun ? target.id : null} t={t} locale={locale} balance={balance} {...gap} /> : null}
    </div>
  );
}
