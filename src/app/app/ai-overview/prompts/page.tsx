import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { AiTabs } from "@/features/ai-overview/tabs";
import { PromptsPanel } from "@/features/ai-prompts/prompts-panel";
import { PROMPT_ITEM } from "@/features/ai-prompts/model";
import { promptResearchOn, readPromptSet } from "@/features/ai-prompts/store";
import { quote } from "@/features/gbp/prices";
import { EmptyCard } from "@/features/reports/parts";
import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiPrompts")) } };
}

export default async function AiPromptsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/ai-overview/prompts", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, ta, locale] = await Promise.all([getTranslations("app.aiPrompts"), getTranslations("app.aiOverview"), getLocale()]);
  const profile = screen.business;
  const [saved, balance] = await Promise.all([profile ? readPromptSet(scope.accountId, profile.id) : null, db.creditBalance.findUnique({ where: { accountId: scope.accountId } })]);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <AiTabs current="prompts" />
      {!profile ? (
        <EmptyCard titulo={ta("noProfileTitle")} texto={ta("noProfileText")} acao={{ href: "/app/profile", rotulo: ta("noProfileAction"), principal: true }} />
      ) : (
        <>
          <p className="oml-s">{t("profileLine", { name: profile.name })}</p>
          <PromptsPanel key={profile.id} profileId={profile.id} initial={saved?.prompts ?? []} researchOn={await promptResearchOn()} price={quote(PROMPT_ITEM)} balance={balance?.balance ?? 0} language={locale} />
          <details className="oml-fold oml-fold-box">
            <summary>{ta("readTitle")}</summary>
            <p className="oml-s">{t("readText")}</p>
          </details>
        </>
      )}
    </div>
  );
}
