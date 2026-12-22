import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { MobileTabs } from "@/ui/app/mobile-tabs";
import { AccessNotice } from "@/ui/app/access-notice";
import { Sidebar } from "@/ui/app/sidebar";
import { Topbar } from "@/ui/app/topbar";
import { auth } from "@/platform/auth/auth";
import { isBillingOn } from "@/features/billing/mode";
import { BillingProvider } from "@/features/billing/when-billing";
import { currentScope, profilesFilter } from "@/features/team/scope";
import { can } from "@/features/team/roles";
import { prisma } from "@/platform/db/prisma";

import { context } from "@/platform/app-context";
import "@/ui/styles/app.css";
import "@/ui/styles/technical.css";
import "@/ui/styles/panels.css";
import "@/features/account/account.css";
import "@/ui/styles/guides.css";
import "@/ui/styles/oml.css";
import "@/ui/app/command-palette.css";
import "@/ui/app/topbar.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return {
    title: { default: t("home"), template: "%s · Open Map SEO" },
    robots: { index: false, follow: false },
  };
}

export default async function Layout({ children }: { children: ReactNode }) {
  const [c, locale, messages, tAccount, tTitles] = await Promise.all([
    context(),
    getLocale(),
    getMessages(),
    getTranslations("app.home"),
    getTranslations("app.titles"),
  ]);
  if (!c) {
    return (
      <div className="app">
        <AccessNotice />
      </div>
    );
  }
  const session = await auth();
  const filter = await profilesFilter();
  const profilesWhere = { accountId: c.accountId ?? "", active: true, ...filter };
  const [eu, balance, scope, profiles, totalProfiles, principal] = await Promise.all([
    session?.user?.id
      ? prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true, lastName: true, email: true, profilePhoto: true } })
      : Promise.resolve(null),
    c.accountId
      ? prisma.creditBalance.findUnique({ where: { accountId: c.accountId }, select: { balance: true } })
      : Promise.resolve(null),
    currentScope(),
    c.accountId
      ? prisma.googleProfile.findMany({
          where: profilesWhere,
          orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
          take: 12,
          select: { id: true, name: true, city: true, favorite: true },
        })
      : Promise.resolve([]),
    c.accountId ? prisma.googleProfile.count({ where: profilesWhere }) : Promise.resolve(0),
    c.accountId
      ? prisma.googleProfile.findFirst({
          where: { accountId: c.accountId, active: true },
          orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);
  const role = scope?.papel ?? "dono";
  const businesses = {
    list: profiles.map((p) => ({ id: p.id, name: p.name, city: p.city, primary: p.id === principal?.id })),
    total: totalProfiles,
    canSwitch: can(role, "escrever"),
    canAdd: can(role, "gerirConta"),
  };
  const user = {
    name: [eu?.name, eu?.lastName].filter(Boolean).join(" ") || session?.user?.name || tAccount("you"),
    email: eu?.email ?? session?.user?.email ?? "",
    photo: eu?.profilePhoto ?? null,
  };
  const billing = isBillingOn();
  const creditsLabel = billing ? tAccount("credits", { n: balance?.balance ?? 0 }) : tAccount("creditsUnlimited");
  const planRow = `${tTitles("planOpen")} · ${creditsLabel}`;
  const activeBusiness = businesses.list.find((b) => b.primary)?.name ?? businesses.list[0]?.name ?? null;

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
    <BillingProvider on={billing}>
    <div className="app cx">
      <Sidebar plan={planRow} user={user} admin={session?.user.role === "SUPER_ADMIN"} role={role} businesses={businesses} />
      <main className="cx-main">
        <Topbar creditsLabel={creditsLabel} activeBusiness={activeBusiness} canPurchase={billing && can(role, "gerirConta")} />
        <div className="cx-content">
          {children}
        </div>
      </main>
      <MobileTabs />
    </div>
    </BillingProvider>
    </NextIntlClientProvider>
  );
}
