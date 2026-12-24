import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { EmptyCard } from "@/features/reports/parts";
import { ReportHero } from "@/features/reports/list/report-hero";
import { reportList } from "@/features/reports/list/report-list-data";
import { countStates, nextAction } from "@/features/reports/list/report-list-model";
import { isLanguage } from "@/features/reports/monthly/report-period";
import { ReportPreview } from "@/features/reports/report-preview";
import { ReportRows } from "@/features/reports/list/report-rows";
import { context } from "@/platform/app-context";
import { requireUser } from "@/platform/auth/session";
import { emailReady } from "@/platform/email";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/list/report-list.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("clientReports")) } };
}

export default async function ReportsPage() {
  const [user, t, locale] = await Promise.all([requireUser(), getTranslations("app.clientReports"), getLocale()]);
  const language = isLanguage(locale) ? locale : "en";
  const [{ rows, month, monthFull, preview }, emailOn, session] = await Promise.all([reportList(user.accountId, language), emailReady().catch(() => false), context()]);
  const withoutCron = !process.env.CRON_SECRET;

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={emailOn ? t("lede") : t("ledeNoEmail")} />

      {rows.length > 0 ? (
        <>
          <ReportHero month={month} monthFull={monthFull} counts={countStates(rows)} next={nextAction(rows)} language={language}>
            <ReportPreview preview={preview} texts={{ empty: t("previewEmpty"), open: t("previewOpen", { client: preview?.client ?? "" }) }} />
          </ReportHero>
          <ReportRows rows={rows} month={month} emailOn={emailOn} />
        </>
      ) : (
        <EmptyCard titulo={t("noClientsTitle")} texto={t("noClientsText")} acao={{ href: "/app/profile", rotulo: t("noClientsAction"), principal: true }} />
      )}

      {!emailOn ? (
        <p className="oml-s" role="note" data-email="off">
          {t("emailOff")} {session?.admin ? <Link href="/app/settings">{t("setupEmailAction")}</Link> : null}
        </p>
      ) : withoutCron ? (
        <p className="oml-s" role="note">
          {t("setupCron")}
        </p>
      ) : null}
    </div>
  );
}
