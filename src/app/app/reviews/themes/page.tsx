import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { readCompetitorsState } from "@/features/competitors/store";
import { scopedQueuedCount } from "@/features/reviews/review-scope";
import { ReviewTabs } from "@/features/reviews/tabs";
import { competitorReaderOn, sentimentAiOn } from "@/features/sentiment/live";
import { competitorQuote, latestSentiments, ownQuote } from "@/features/sentiment/run";
import { ThemesScreen } from "@/features/sentiment/screen";
import { clientGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";
import { context } from "@/platform/app-context";
import { prisma } from "@/platform/db/prisma";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/app/reviews-posts.css";
import "@/features/sentiment/themes.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.reviewThemes");
  return { title: { absolute: screenTitle(t("title")) } };
}

export default async function ReviewThemesPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  const [t, locale] = await Promise.all([getTranslations("app.reviewThemes"), getLocale()]);
  const profile = c.accountId ? await prisma.googleProfile.findFirst({ where: { accountId: c.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true } }) : null;
  if (!c.accountId || !profile) {
    return (
      <div className="oml-page ap">
        <PageHeader title={t("title")} lede={t("noProfile")} />
      </div>
    );
  }
  const accountId = c.accountId;
  const [quoted, latest, competitors, queued] = await Promise.all([ownQuote(accountId, profile.id), latestSentiments(accountId, profile.id), readCompetitorsState(accountId, profile.id), currentScope().then((scope) => (scope ? scopedQueuedCount(scope) : 0))]);
  const list = (competitors.ultima?.leitura.competitors ?? []).slice(0, 8).map((competitor) => ({ placeId: competitor.placeId, name: competitor.name, rating: competitor.rating, reviewCount: competitor.reviewCount }));
  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")} />
      <ReviewTabs current="themes" queued={queued} />
      <ThemesScreen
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
