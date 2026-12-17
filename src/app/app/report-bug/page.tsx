import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/ui/app/page-header";
import { BugReport } from "@/features/reports/bug-report";
import { screenTitle } from "@/demo/health";
import { bugDelivery } from "@/features/reports/delivery";
import { requireUser } from "@/platform/auth/session";

import pacote from "../../../../package.json";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reportBug")) } };
}

export default async function ReportBugPage() {
  const [user, t, delivery] = await Promise.all([requireUser(), getTranslations("app.reportBug"), bugDelivery()]);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <BugReport email={user.email} versao={pacote.version} lockout={delivery.estado === "pronta" ? null : delivery.estado} />
      <p className="oml-s">
        {t("beforeText")} <Link href="/app/health">{t("healthLink")}</Link>
      </p>
    </div>
  );
}
