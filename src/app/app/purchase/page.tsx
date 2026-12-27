import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { userIsAdmin } from "@/features/admin/admin-access";
import { OwnCredits } from "@/features/credits/own-credits";
import { spendsCredits } from "@/features/gbp/balance";
import { HostedCredits } from "@/features/hosted/credits";
import { userHasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { isBillingOn } from "@/platform/credits/mode";
import { freshHostedState } from "@/platform/hosted/account";
import { PageHeader } from "@/ui/app/page-header";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("purchase")) }, robots: { index: false, follow: false } };
}

export default async function PurchasePage() {
  const user = await requireUser();
  if (isBillingOn()) {
    const [admin, history] = await Promise.all([userIsAdmin(), userHasPermission(user.id, "gerirConta")]);
    return <OwnCredits accountId={user.accountId} email={user.email} admin={admin} history={history} />;
  }
  if (spendsCredits()) return <HostedCredits state={await freshHostedState()} admin={await userIsAdmin()} />;
  const [t, credits] = await Promise.all([getTranslations("app.titles"), getTranslations("app.credits")]);
  return (
    <div className="oml-page">
      <PageHeader title={t("purchase")} lede={credits("free")} />
    </div>
  );
}
