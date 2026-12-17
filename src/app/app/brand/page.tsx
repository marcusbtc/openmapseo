import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/ui/app/page-header";
import { BrandForm } from "@/features/agency/brand-form";
import { routeGuard } from "@/features/team/guard";
import { readSavedBrand } from "@/features/agency/brand";
import { db } from "@/platform/db/db";
import { screenTitle } from "@/demo/health";
import { currentScope } from "@/features/team/scope";

import { saveBrandAction } from "@/features/agency/brand-actions";

import "@/ui/styles/settings.css";
import "@/features/agency/brand.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("brand")) } };
}

export default async function BrandPage() {
  const lockout = await routeGuard("/app/brand");
  if (lockout) return lockout;
  const e = await currentScope();
  if (!e) return null;
  const [saved, account, t] = await Promise.all([readSavedBrand(e.accountId), db.account.findUnique({ where: { id: e.accountId }, select: { name: true } }), getTranslations("app.marca")]);
  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")} />
      <section className="oml-card">
        <BrandForm acao={saveBrandAction} initial={saved} accountName={account?.name ?? null} />
      </section>
    </div>
  );
}
