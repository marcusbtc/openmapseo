import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { readSavedBrand } from "@/features/agency/brand";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { addReferenceAction, removeReferenceAction, saveProfileBrandAction } from "@/features/profile-brand/actions";
import { EMPTY_PROFILE_BRAND } from "@/features/profile-brand/model";
import { ProfileEditor } from "@/features/profile-brand/profile-editor";
import { readProfileBrand } from "@/features/profile-brand/store";
import { routeGuard } from "@/features/team/guard";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/agency/brand.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profileBrand")) } };
}

export default async function ProfileBrandPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const lockout = await routeGuard("/app/brand/profile");
  if (lockout) return lockout;
  const screen = await businessScreen("/app/brand/profile", await searchParams);
  if (screen.notice) return screen.notice;
  const [scope, t] = await Promise.all([currentScope(), getTranslations("app.brand.profile")]);
  if (!scope) return null;
  const { business } = screen;
  if (!business) {
    return (
      <div className="oml-page">
        <PageHeader title={t("title")} lede={t("noBusiness")}>
          <Link className="oml-btn" href="/app/connections/businesses">
            {t("connect")}
          </Link>
        </PageHeader>
      </div>
    );
  }
  const [saved, agency, account] = await Promise.all([
    readProfileBrand(scope.accountId, business.id),
    readSavedBrand(scope.accountId),
    db.account.findUnique({ where: { id: scope.accountId }, select: { name: true } }),
  ]);
  const brand = saved ?? EMPTY_PROFILE_BRAND;
  const photos = { add: addReferenceAction.bind(null, business.id), remove: removeReferenceAction.bind(null, business.id) };
  return (
    <div className="oml-page">
      <PageHeader title={t("title")}>
        <Link className="oml-btn3" href="/app/brand">
          {t("back")}
        </Link>
        <BusinessSelect />
      </PageHeader>
      <ProfileEditor key={business.id} save={saveProfileBrandAction.bind(null, business.id)} photos={photos} initial={brand} agency={agency} accountName={account?.name ?? null} clientName={business.name} />
    </div>
  );
}
