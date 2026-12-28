import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { quote } from "@/features/gbp/prices";
import { questionsAddress } from "@/features/questions/address";
import { AskForm } from "@/features/questions/ask-form";
import { IntentHero } from "@/features/questions/intent-hero";
import { cleanSubject, isQuestionsCountry, QUESTIONS_COUNTRY_LIST, type QuestionsCountry } from "@/features/questions/read";
import { QuestionResults, RecentSearches } from "@/features/questions/results";
import { QUESTIONS_ITEM, readQuestionsState } from "@/features/questions/store";
import { currentScope } from "@/features/team/scope";
import { dateFormatter } from "@/platform/i18n/dates";
import type { PageQuery } from "@/ui/app/business-address";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/questions/questions.css";

export const dynamic = "force-dynamic";

const COUNTRY_OF_LANGUAGE: Readonly<Record<string, QuestionsCountry>> = { "pt-BR": "BR", es: "MX" };
const EXAMPLES = ["example1", "example2", "example3"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("questions")) } };
}

const one = (value: PageQuery[string]) => (typeof value === "string" ? value : null);

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/questions", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.questions"), getLocale()]);
  const wanted = { subject: cleanSubject(one(query.q)), country: one(query.c) };
  const { configured, balance, current, recent, homeCountry } = await readQuestionsState(scope.accountId, screen.business?.id ?? null, wanted);
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const nameOf = (id: string) => names.of(id) ?? id;
  const countries = QUESTIONS_COUNTRY_LIST.map((id) => ({ id, name: nameOf(id) }));
  const day = dateFormatter(locale, { dateStyle: "medium" });
  const country = current?.country ?? (isQuestionsCountry(wanted.country) ? wanted.country : (homeCountry ?? COUNTRY_OF_LANGUAGE[locale] ?? "US"));
  const start = wanted.subject ? { title: t("readyTitle"), text: t("readyText") } : { title: t("startTitle"), text: t("startText") };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      {configured ? null : (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("notConfigured")}
        </p>
      )}
      <section className="oml-card" aria-label={t("formLabel")}>
        {current ? null : (
          <div className="qs-title">
            <h2 className="oml-h2">{start.title}</h2>
            <p className="oml-p">{start.text}</p>
          </div>
        )}
        <AskForm key={screen.business?.id} profileId={screen.business?.id ?? null} countries={countries} subject={current?.subject ?? wanted.subject ?? ""} country={country} answered={current !== null} configured={configured} credits={quote(QUESTIONS_ITEM)} balance={balance} />
        {current || wanted.subject ? null : (
          <p className="qs-examples">
            {t("examples")}
            {EXAMPLES.map((example) => (
              <Link key={example} className="qs-search" href={questionsAddress(t(example), country)}>
                {t(example)}
              </Link>
            ))}
          </p>
        )}
      </section>
      {current ? (
        <>
          <IntentHero search={current} day={day} countryName={nameOf(current.country)} t={t} />
          <QuestionResults search={current} t={t} />
        </>
      ) : null}
      {recent.length > (current ? 1 : 0) ? <RecentSearches recent={recent} nameOf={nameOf} day={day} t={t} /> : null}
    </div>
  );
}
