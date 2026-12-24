import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { AgencyEditor } from "@/features/agency/agency-editor";
import { readSavedBrand } from "@/features/agency/brand";
import { saveBrandAction } from "@/features/agency/brand-actions";
import { ClientBrands } from "@/features/profile-brand/client-brands";
import { listProfileBrands } from "@/features/profile-brand/store";
import { routeGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/agency/brand.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("brand")) } };
}

export default async function BrandPage() {
  const lockout = await routeGuard("/app/brand");
  if (lockout) return lockout;
  const scope = await currentScope();
  if (!scope) return null;
  const [saved, account, profiles, t] = await Promise.all([
    readSavedBrand(scope.accountId),
    db.account.findUnique({ where: { id: scope.accountId }, select: { name: true } }),
    listProfileBrands(scope.accountId),
    getTranslations("app.brand"),
  ]);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <AgencyEditor save={saveBrandAction} initial={saved} accountName={account?.name ?? null} clientName={profiles[0]?.name ?? null} />
      <ClientBrands profiles={profiles} />
    </div>
  );
}
