import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import { browserName } from "@/features/reports/bug-report/browser-name";
import { screenFromPath } from "@/features/reports/bug-report/bug-options";
import { BugReport } from "@/features/reports/bug-report/bug-report";
import { reportedBusiness } from "@/features/reports/bug-report/bug-send";
import { bugDelivery } from "@/features/reports/monthly/delivery";
import { screenTitle } from "@/demo/health";
import { requireUser } from "@/platform/auth/session";
import { PageHeader } from "@/ui/app/page-header";

import pacote from "../../../../package.json";

import "@/features/reports/reports.css";
import "@/features/reports/bug-report/bug-report.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reportBug")) } };
}

export default async function ReportBugPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, t, delivery, query, sent] = await Promise.all([requireUser(), getTranslations("app.reportBug"), bugDelivery(), searchParams, headers()]);
  const details = { version: pacote.version, browser: browserName(sent.get("user-agent")), business: await reportedBusiness(user.accountId) };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <BugReport email={user.email} details={details} origin={screenFromPath([query.from].flat()[0])} lockout={delivery.estado === "pronta" ? null : delivery.estado} />
    </div>
  );
}
