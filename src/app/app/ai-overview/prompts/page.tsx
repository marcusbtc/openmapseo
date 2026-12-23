import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { AiTabs } from "@/features/ai-overview/tabs";
import { PromptsPanel } from "@/features/ai-prompts/prompts-panel";
import { PROMPT_ITEM } from "@/features/ai-prompts/model";
import { promptResearchOn, readPromptSet } from "@/features/ai-prompts/store";
import { quote } from "@/features/gbp/prices";
import { EmptyCard } from "@/features/reports/parts";
import { screenTitle } from "@/demo/health";
import { clientGuard } from "@/features/team/guard";
import { requireUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiPrompts")) } };
}

export default async function AiPromptsPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [user, t, ta, locale] = await Promise.all([requireUser(), getTranslations("app.aiPrompts"), getTranslations("app.aiOverview"), getLocale()]);
  const [profile, balance] = await Promise.all([
    db.googleProfile.findFirst({ where: { accountId: user.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true } }),
    db.creditBalance.findUnique({ where: { accountId: user.accountId } }),
  ]);
  const saved = profile ? await readPromptSet(user.accountId, profile.id) : null;

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <AiTabs current="prompts" />
      {!profile ? (
        <EmptyCard titulo={ta("noProfileTitle")} texto={ta("noProfileText")} acao={{ href: "/app/profile", rotulo: ta("noProfileAction"), principal: true }} />
      ) : (
        <>
          <p className="oml-s">{t("profileLine", { name: profile.name })}</p>
          <PromptsPanel profileId={profile.id} initial={saved?.prompts ?? []} researchOn={await promptResearchOn()} price={quote(PROMPT_ITEM)} balance={balance?.balance ?? 0} language={locale} />
          <details className="oml-fold oml-fold-box">
            <summary>{ta("readTitle")}</summary>
            <p className="oml-s">{t("readText")}</p>
          </details>
        </>
      )}
    </div>
  );
}
