import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { readCompetitorsState } from "@/features/competitors/store";
import { queuedCount } from "@/features/reviews/inbox/inbox-store";
import { ReviewTabs } from "@/features/reviews/tabs";
import { competitorReaderOn, sentimentAiOn } from "@/features/sentiment/live";
import { competitorQuote, latestSentiments, ownQuote } from "@/features/sentiment/run";
import { ThemesScreen } from "@/features/sentiment/screen";
import { requireUser } from "@/platform/auth/session";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/app/reviews-posts.css";
import "@/features/sentiment/themes.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.reviewThemes");
  return { title: { absolute: screenTitle(t("title")) } };
}

export default async function ReviewThemesPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/reviews/themes", await searchParams);
  if (screen.notice) return screen.notice;
  const { accountId } = await requireUser();
  const profile = screen.business;
  const [t, locale] = await Promise.all([getTranslations("app.reviewThemes"), getLocale()]);
  if (!accountId || !profile) {
    return (
      <div className="oml-page ap">
        <PageHeader title={t("title")} lede={t("noProfile")} />
      </div>
    );
  }
  const [quoted, latest, competitors, queued] = await Promise.all([ownQuote(accountId, profile.id), latestSentiments(accountId, profile.id), readCompetitorsState(accountId, profile.id), queuedCount(accountId, profile.googleLocation ? [profile.googleLocation] : [])]);
  const list = (competitors.ultima?.leitura.competitors ?? []).slice(0, 8).map((competitor) => ({ placeId: competitor.placeId, name: competitor.name, rating: competitor.rating, reviewCount: competitor.reviewCount }));
  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <ReviewTabs current="themes" queued={queued} />
      <ThemesScreen
        key={profile.id}
        profileId={profile.id}
        own={latest.own}
        ownQuote={{ reviews: quoted.reviews, credits: quoted.credits }}
        competitors={list}
        analyses={latest.competitors}
        competitorPrice={competitorQuote()}
        aiOn={await sentimentAiOn()}
        readerOn={competitorReaderOn()}
        locale={locale}
        profileName={profile.name}
      />
    </div>
  );
}
