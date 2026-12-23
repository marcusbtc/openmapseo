import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { BusinessSelect } from "@/features/businesses/business-select";
import { ProtectionDetailScreen } from "@/features/profile-protection/detail";
import { AUTO_RESTORE_DAILY_CAP, monthlyCredits, upgradeCost } from "@/features/profile-protection/model";
import { protectionDetail } from "@/features/profile-protection/overview";
import type { Translate } from "@/features/profile-protection/values";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";

import { ProfileEditHistory } from "@/features/profile-edit/history";
import "@/features/profile-protection/protection.css";
import "@/features/profile-edit/profile-edit.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("protection")) } };
}

export default async function ProfileProtectionDetailPage({ params }: { params: Promise<{ profileId: string }> }) {
  const { profileId } = await params;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.protection"), getLocale()]);
  const detail = sees(scope.perfis, profileId) ? await protectionDetail(scope.accountId, profileId) : null;
  if (!detail) {
    return (
      <div className="oml-page pp" data-protection="detail">
        <PageHeader title={t("title")}>
          <BusinessSelect />
        </PageHeader>
        <section className="oml-empty">
          <p className="oml-p">{t("notFound")}</p>
          <Link className="oml-btn" href="/app/profile-protection">
            {t("back")}
          </Link>
        </section>
      </div>
    );
  }
  const row = await db.profileProtection.findUnique({ where: { accountId_profileId: { accountId: scope.accountId, profileId } }, select: { periodCredits: true, periodItem: true } });
  const base = monthlyCredits(false);
  const auto = monthlyCredits(true);
  return (
    <ProtectionDetailScreen
      t={t as unknown as Translate}
      detail={detail}
      locale={locale}
      canManage={can(scope.papel, "gerirConta")}
      canAct={can(scope.papel, "escrever")}
      prices={{ base, auto, chargeBase: base, chargeAuto: auto, cap: AUTO_RESTORE_DAILY_CAP }}
      upgrade={row ? upgradeCost(true, row.periodCredits, row.periodItem) : 0}
      now={new Date()}
      picker={<BusinessSelect />}
      edits={<ProfileEditHistory accountId={scope.accountId} profileId={profileId} folded={false} />}
    />
  );
}
