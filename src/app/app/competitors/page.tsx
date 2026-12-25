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
import type { PageQuery } from "@/features/businesses/address";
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
    botao: t(alreadySearched ? "refresh" : "search"),
    searching: t("searching"),
    custo: t("cost", { n: price }),
    saldo: t("balance", { balance }),
    topUp: t("topUp"),
    addCredits: t("addCredits"),
    feito: t("done", { total: "{total}" }),
    repetido: t("repeated"),
    erroSaldo: t("errBalance", { price: "{price}", balance: "{balance}" }),
    searchError: t("errSearch"),
    erroVazio: t("errEmpty"),
    missingError: t("errMissing"),
    erroOutro: t("errOther"),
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

  const { alvo, saldo, preco, ultima } = state;
  const missing = !alvo.categoria?.trim() || !alvo.cidade?.trim();
  if (missing && !ultima) {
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

  const gap = ultima ? await readGapState(scope.accountId, alvo.id, alvo.site, ultima.leitura) : null;
  const canRun = can(scope.papel, "escrever");
  const button = canRun ? <SearchCompetitors key={alvo.id} profileId={alvo.id} t={searchTexts(t, preco, saldo, ultima !== null)} desligado={missing} lowBalance={saldo < preco} /> : null;

  if (!ultima) {
    return (
      <div className="oml-page cc">
        <PageHeader title={t("title")} lede={t("lede")}>
          <BusinessSelect />
        </PageHeader>
        <section className="oml-empty">
          <p className="oml-p">{t("emptyText", { term: alvo.categoria ?? "", city: alvo.cidade ?? "" })}</p>
          {button}
        </section>
      </div>
    );
  }

  const { leitura, lidaEm } = ultima;
  const date = lidaEm ? dateFormatter(locale, { dateStyle: "medium" }).format(lidaEm) : null;
  const lede = (
    <>
      {leitura.source === "exemplo" ? <span className="oml-chip cc-chip">{t("example")}</span> : null}
      {t("query", { term: leitura.term, city: leitura.city })}
      {date ? ` · ${t("readAt", { date })}` : null}
    </>
  );

  return (
    <div className="oml-page cc">
      <PageHeader title={t("title")} lede={lede}>
        <BusinessSelect />
        {button}
      </PageHeader>
      <CompetitorsScreen leitura={leitura} t={t} locale={locale} />
      {gap && (gap.available || gap.ultima) ? <KeywordGap key={alvo.id} profileId={canRun ? alvo.id : null} t={t} locale={locale} saldo={saldo} {...gap} /> : null}
    </div>
  );
}
