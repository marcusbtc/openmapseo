import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { MobileTabs } from "@/ui/app/mobile-tabs";
import { AccessNotice } from "@/ui/app/access-notice";
import { Sidebar } from "@/features/shell/sidebar";
import { Topbar } from "@/features/shell/topbar";
import { auth } from "@/platform/auth/auth";
import { isBillingOn } from "@/platform/credits/mode";
import { BillingProvider } from "@/features/credits/when-billing";
import { currentScope, profilesFilter } from "@/features/team/scope";
import { BusinessProvider } from "@/features/businesses/current-business";
import { readBalance, spendsCredits } from "@/features/gbp/balance";
import { HostedNotice } from "@/features/hosted/shell-notice";
import { can } from "@/platform/auth/roles";
import { mainBusinessFor, requestedBusiness } from "@/features/businesses/scoped-business";
import { prisma } from "@/platform/db/prisma";
import { ClientTexts } from "@/platform/i18n/client-texts/client-texts";
import { parseLocale } from "@/platform/i18n/locale";
import { freshHostedState } from "@/platform/hosted/account";
import { HOSTED_SERVICES, usesHosted } from "@/platform/hosted/state";

import { RoleProvider } from "@/ui/app/opens";
import { WriterProvider } from "@/ui/app/writer";
import { context } from "@/platform/app-context";
import "@/ui/styles/app.css";
import "@/ui/styles/technical.css";
import "@/ui/styles/panels.css";
import "@/features/account/account.css";
import "@/ui/styles/guides.css";
import "@/ui/styles/oml.css";
import "@/features/businesses/businesses.css";
import "@/features/shell/command-palette.css";
import "@/features/shell/topbar.css";
import "@/features/shell/nav-section.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return {
    title: { default: t("home"), template: "%s · Open Map SEO" },
    robots: { index: false, follow: false },
  };
}

export default async function Layout({ children }: { children: ReactNode }) {
  const [c, hosted, locale, tAccount, tTitles, tNav] = await Promise.all([
    context(),
    freshHostedState(),
    getLocale(),
    getTranslations("app.home"),
    getTranslations("app.titles"),
    getTranslations("app.nav"),
  ]);
  if (!c) {
    return (
      <div className="app">
        <AccessNotice />
      </div>
    );
  }
  const session = await auth();
  const [filter, scope] = await Promise.all([profilesFilter(), currentScope()]);
  const [eu, balance, profiles, main, chosen] = await Promise.all([
    session?.user?.id
      ? prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true, lastName: true, email: true, profilePhoto: true } })
      : Promise.resolve(null),
    c.accountId ? readBalance(c.accountId) : 0,
    c.accountId
      ? prisma.googleProfile.findMany({
          where: { accountId: c.accountId, active: true, ...filter },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: { id: true, name: true, city: true },
        })
      : Promise.resolve([]),
    scope ? mainBusinessFor(scope) : Promise.resolve(null),
    scope ? requestedBusiness(scope, undefined) : Promise.resolve(null),
  ]);
  const role = scope?.role ?? "dono";
  const businesses = profiles.map((p) => ({ ...p, primary: p.id === main?.id }));
  const user = {
    name: [eu?.name, eu?.lastName].filter(Boolean).join(" ") || session?.user?.name || tAccount("you"),
    email: eu?.email ?? session?.user?.email ?? "",
    photo: eu?.profilePhoto ?? null,
  };
  const credits = spendsCredits();
  const creditsLabel = credits ? tAccount("credits", { n: balance }) : tAccount("creditsUnlimited");
  const admin = session?.user.role === "SUPER_ADMIN";
  const planRow = `${tTitles("planOpen")} · ${creditsLabel}`;

  return (
    <ClientTexts locale={parseLocale(locale)}>
    <BillingProvider on={isBillingOn()} hosted={HOSTED_SERVICES.filter(usesHosted)}>
    <BusinessProvider businesses={businesses} saved={chosen?.state === "found" ? chosen.business.id : null}>
    <RoleProvider role={role}>
    <WriterProvider canWrite={can(role, "escrever")}>
    <div className="app cx">
      <a className="cx-skip oml-btn" href="#content">
        {tNav("skip")}
      </a>
      <Sidebar plan={planRow} user={user} admin={admin} role={role} />
      <main className="cx-main">
        <Topbar creditsLabel={creditsLabel} canPurchase={credits && can(role, "gerirConta")} />
        <div className="cx-content" id="content" tabIndex={-1}>
          <HostedNotice state={hosted} admin={admin} />
          {children}
        </div>
      </main>
      <MobileTabs />
    </div>
    </WriterProvider>
    </RoleProvider>
    </BusinessProvider>
    </BillingProvider>
    </ClientTexts>
  );
}
