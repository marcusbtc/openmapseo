import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { AllNumbers, EarlierAnalyses } from "@/features/domain/all-numbers";
import { analysisCost } from "@/features/domain/analyze";
import { AnalyzeDialog } from "@/features/domain/analyze-dialog";
import { AnalyzeDomain, type AnalyzeTexts } from "@/features/domain/analyze-form";
import { focusOf, missingSites, type Focus } from "@/features/domain/board";
import { CompareCard } from "@/features/domain/compare-card";
import { FocusCard } from "@/features/domain/focus-card";
import { OrbitGuide } from "@/features/domain/link-orbit";
import { LinksCard } from "@/features/domain/links-card";
import { DOMAIN_COUNTRY_LIST, normalizeDomain } from "@/features/domain/read";
import { SiteHero, type Previous } from "@/features/domain/site-hero";
import { readDomainBoard, type AnalysisView, type DomainState } from "@/features/domain/store";
import type { DomainTexts } from "@/features/domain/texts";
import { VisitsCard } from "@/features/domain/visits-card";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/domain/domain.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("domain")) } };
}

function analyzeTexts(t: DomainTexts, balance: number, alreadyAnalyzed: boolean): AnalyzeTexts {
  return {
    domainLabel: t("domainLabel"),
    countryLabel: t("countryLabel"),
    countries: DOMAIN_COUNTRY_LIST.map((p) => ({ value: p, label: t(`countries.${p}`) })),
    button: alreadyAnalyzed ? t("analyzeAgain") : t("analyze"),
    analyzing: t("analyzing"),
    cost: t("cost", { credits: analysisCost() }),
    balance: t("balance", { balance }),
    topUp: t("topUp"),
    done: t("done"),
    doneWithoutBacklinks: t("doneNoBacklinks"),
    repeated: t("repeated"),
    errorCredits: t("errorBalance", { balance: "{balance}", cost: "{cost}" }),
    errorNoAccess: t("errorNoAccess"),
    noSubscriptionError: t("errorNoSubscription"),
    domainError: t("errorDomain"),
    errorApi: t("errorApi"),
    errorInvalid: t("errorInvalid"),
  };
}

type Reading = DomainState["history"][number];

function previousOf(history: readonly Reading[], value: (reading: Reading) => number | null, locale: string): Previous {
  const before = history.slice(1).find((reading) => value(reading) !== null);
  if (!before) return null;
  const sameYear = before.checkedAt.getUTCFullYear() === history[0]!.checkedAt.getUTCFullYear();
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
  return { value: value(before)!, when: day.format(before.checkedAt) };
}

const siteOf = ({ domain, backlinks }: AnalysisView) => ({ domain: domain, backlinks });

export default async function DomainPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/domain", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.domain"), getLocale()]);
  const request = typeof query.d === "string" ? query.d : null;
  const { state, own, compared } = await readDomainBoard(scope.accountId, request, screen.business?.id ?? null);
  const current = state.current;
  const number = new Intl.NumberFormat(locale);
  const day = dateFormatter(locale, { dateStyle: "medium" });
  const form = { profileId: state.profileId, configured: state.configured, initialCountry: current?.country ?? state.profileCountry };
  const dialog = { ...form, title: t("formTitle"), close: t("close") };

  const header = (
    <PageHeader title={t("title")} lede={t("lede")}>
      <BusinessSelect />
    </PageHeader>
  );
  const notConfigured = state.configured ? null : (
    <p className="oml-notice" data-tone="warn" role="note">
      {t("notConfigured")}
    </p>
  );

  if (!current) {
    const domain = normalizeDomain(request) ?? own ?? "";
    return (
      <div className="oml-page">
        {header}
        {notConfigured}
        <div className="dom-start">
          <section className="oml-card" aria-labelledby="dom-start-title">
            <div className="dom-title">
              <h2 className="oml-h2" id="dom-start-title">
                {t("startTitle")}
              </h2>
              <p className="oml-p">{t("startText")}</p>
            </div>
            <AnalyzeDomain key={state.profileId} {...form} initialDomain={domain} t={analyzeTexts(t, state.balance, false)} />
          </section>
          <OrbitGuide domain={domain || t("yourSite")} t={t} />
        </div>
      </div>
    );
  }

  const ownAnalysis = compared.find((site) => site.domain === own) ?? null;
  const isRival = own !== null && current.domain !== own;
  const others = compared.filter((site) => site.domain !== current.domain).map(siteOf);
  const missing = isRival && ownAnalysis ? missingSites(siteOf(ownAnalysis), [siteOf(current)]).map((link) => link.domain) : [];
  const rivalFocus: Focus[] = missing.length ? [{ kind: "gap", sites: missing }] : [];
  const compareOwn = isRival && !ownAnalysis;
  const readAt = current.checkedAt.getTime();

  return (
    <div className="oml-page">
      {header}
      {notConfigured}
      <SiteHero analysis={current} previous={previousOf(state.history, (reading) => reading.authority, locale)} readAt={day.format(current.checkedAt)} number={number} t={t}>
        <AnalyzeDialog key={`${current.domain}-${readAt}`} {...dialog} className="oml-btn" label={t("analyzeAgain")} initialDomain={current.domain} t={analyzeTexts(t, state.balance, true)} />
      </SiteHero>

      <div className="dom-pair">
        <FocusCard
          title={t(isRival ? "focusRivalTitle" : "focusTitle")}
          focus={isRival ? rivalFocus : focusOf({ own: siteOf(current), others, organic: current.overview?.organic ?? null })}
          empty={t(!isRival ? "focusNone" : ownAnalysis ? "focusRivalNone" : "focusRivalNoOwn")}
          locale={locale}
          t={t}
        />
        <CompareCard sites={compared} own={own} current={current.domain} number={number} t={t}>
          <AnalyzeDialog key={`${current.domain}-${readAt}`} {...dialog} className="oml-btn2" label={t(compareOwn ? "compareOwn" : "compareAdd")} initialDomain={compareOwn ? own : ""} t={analyzeTexts(t, state.balance, false)} />
        </CompareCard>
      </div>

      <div className="dom-pair">
        <LinksCard analysis={current} month={dateFormatter(locale, { month: "short", year: "numeric" })} t={t} />
        <VisitsCard analysis={current} previous={previousOf(state.history, (reading) => reading.traffic, locale)} line={state.history.flatMap((reading) => reading.traffic ?? []).reverse()} number={number} t={t} />
      </div>

      <div className="oml-folds">
        <AllNumbers analysis={current} number={number} usd={new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 })} day={day} t={t} />
        {state.history.length > 1 ? <EarlierAnalyses history={state.history} number={number} day={day} t={t} /> : null}
      </div>
    </div>
  );
}
