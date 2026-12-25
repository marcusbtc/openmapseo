import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { monthlyCredits } from "@/features/profile-protection/model";
import { ProtectionScreen } from "@/features/profile-protection/screen";
import { protectionOverview } from "@/features/profile-protection/overview";
import type { Translate } from "@/features/profile-protection/values";
import { can } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import "@/features/profile-protection/protection.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("protection")) } };
}

export default async function ProfileProtectionPage() {
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale, overview, balance] = await Promise.all([
    getTranslations("app.protection"),
    getLocale(),
    protectionOverview(scope.accountId, scope.profiles),
    db.creditBalance.findUnique({ where: { accountId: scope.accountId }, select: { balance: true } }),
  ]);
  return (
    <ProtectionScreen
      t={t as unknown as Translate}
      overview={overview}
      locale={locale}
      canEdit={can(scope.role, "gerirConta")}
      balance={balance?.balance ?? 0}
      prices={{ base: monthlyCredits(false), auto: monthlyCredits(true) }}
    />
  );
}
