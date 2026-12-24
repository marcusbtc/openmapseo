import type { Metadata } from "next";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { KeywordsScreen } from "@/features/keywords/screen";
import type { KeywordTexts } from "@/features/keywords/copy";
import { countryLocation, countryOptions } from "@/features/pre-analysis/countries";
import { starterKeywords } from "@/features/keyword-suggestions/store";
import { screenTitle } from "@/demo/health";
import { runKeywordResearchAction, runRelatedKeywordsAction } from "@/features/keywords/actions";
import { MORE_FAILURES } from "@/features/keywords/more-form";
import { keywordForm } from "@/features/keywords/request";
import { sort } from "@/features/keywords/search";
import { keywordResearchCredits, moreKeywordsCredits, storedResearch } from "@/features/keywords/store";
import { prisma } from "@/platform/db/prisma";
import { listKeywordLists } from "@/features/keyword-lists/store";
import { SaveToList } from "@/features/keyword-lists/save-research";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";

import "@/features/keywords/keywords.css";
import "@/features/keyword-lists/keyword-lists.css";
import "@/features/keyword-suggestions/suggestions.css";
import { PageHeader } from "@/ui/app/page-header";

function text(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("keywords")) } };
}

export const dynamic = "force-dynamic";

const FAILURES = ["limite", "provedor", "local", "saldo", "vazio"] as const;

export default async function KeywordsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/keywords", sp);
  if (screen.notice) return screen.notice;
  const businessId = screen.business?.id ?? null;
  const [scope, locale, messages] = await Promise.all([currentScope(), getLocale(), getMessages()]);
  if (!scope) return null;
  const texts = (messages as unknown as { app: { keywords: KeywordTexts } }).app.keywords;

  const prepared = await keywordForm(scope.accountId, businessId, { market: text(sp.market), country: text(sp.country), service: text(sp.service), synonyms: text(sp.synonyms), neighborhoods: sp.neighborhoods === undefined ? undefined : text(sp.neighborhoods) }, locale);
  const { market, city, country, service } = prepared;
  const countries = countryOptions(locale).filter((option) => countryLocation(option.id) !== null).map(({ id, name }) => ({ id, name }));
  const place = market === "online" ? countries.find((option) => option.id === country)?.name : city;
  const listCountry = market === "online" ? country : null;
  const synonymsText = prepared.synonyms;
  const neighborhoodsText = prepared.neighborhoods;
  const failed = text(sp.failed);
  const failure = FAILURES.find((reason) => reason === failed) ?? null;
  const result = prepared.request && !failure ? storedResearch(prepared.request) : null;
  const related = result?.tipo === "real" ? result.related : null;
  const terms = result?.tipo === "real" ? (related ? sort([...result.research.termos, ...related.terms]) : result.research.termos) : null;
  const moreFailure = MORE_FAILURES.find((reason) => reason === text(sp.more)) ?? null;
  const origin = result?.tipo === "real" ? result.nivel : "cidade";
  const waiting = Boolean(prepared.request) && !failure && !result;
  const balance = (await prisma.creditBalance.findUnique({ where: { accountId: scope.accountId }, select: { balance: true } }))?.balance ?? 0;

  const listTexts = (messages as unknown as { app: { keywordLists: { saveLabel: string; saveNew: string; saveShown: string; saving: string; savedTo: string; openList: string; errors: Record<string, string> } } }).app.keywordLists;
  const save =
    terms && can(scope.papel, "escrever") ? (
      <SaveToList
        config={{
          lists: (await listKeywordLists(scope.accountId, scope.perfis)).filter((l) => l.country === listCountry).map((l) => ({ id: l.id, name: l.name, profileId: l.profileId })),
          profileId: businessId,
          country: listCountry,
          newName: [service, place].filter(Boolean).join(" · ").slice(0, 80),
          texts: { label: listTexts.saveLabel, newList: listTexts.saveNew, save: listTexts.saveShown, saving: listTexts.saving, saved: listTexts.savedTo, open: listTexts.openList, errors: listTexts.errors },
        }}
        items={terms.map((x) => ({ keyword: x.texto, volume: x.volume.tipo === "numero" ? x.volume.valor : 0, cpc: x.cpc }))}
      />
    ) : undefined;

  return (
    <div className="oml-page pk">
      <PageHeader title={texts.title} lede={texts.lede}>
        <BusinessSelect />
      </PageHeader>
      <KeywordsScreen key={businessId} market={market} cidade={city} country={country} countries={countries} starters={await starterKeywords(scope.accountId, businessId)} service={service} synonyms={synonymsText} neighborhoods={neighborhoodsText} termos={terms} texts={texts} locale={locale} origem={origin} falha={failure} credits={keywordResearchCredits()} balance={balance} waiting={waiting} action={runKeywordResearchAction} more={can(scope.papel, "escrever") ? { related, failure: moreFailure, credits: moreKeywordsCredits(), action: runRelatedKeywordsAction } : undefined} save={save} businessId={businessId} />
    </div>
  );
}
