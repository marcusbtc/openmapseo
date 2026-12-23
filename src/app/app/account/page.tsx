import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { PageHeader } from "@/ui/app/page-header";
import { hasCancellablePlan } from "@/features/billing/stripe/cancel-plans";
import { DeleteAccountForm, ProfileForm, PreferencesForm, AccountPhoto } from "@/features/account/forms";
import { auth } from "@/platform/auth/auth";
import { readRole, can } from "@/features/team/roles";
import { prisma } from "@/platform/db/prisma";

import { AccountTabs } from "@/features/account/tabs";

import "@/ui/styles/settings.css";
import { dateFormatter } from "@/platform/i18n/dates";

const fmtData = (locale: string) => dateFormatter(locale, { month: "long", year: "numeric" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("account")) } };
}

export default async function MyAccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const u = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { accountId: true, name: true, lastName: true, email: true, profilePhoto: true, createdAt: true, emailNotifications: true, role: true },
  });
  if (!u) redirect("/login");
  const name = [u.name, u.lastName].filter(Boolean).join(" ");
  const t = await getTranslations("app.telas.account");
  const locale = await getLocale();
  const plan = await hasCancellablePlan(prisma, u.accountId);

  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")}>
        <AccountTabs atual="/app/account" conta={t("title")} ajustes={t("settings")} extensao={t("extension")} aria={t("aria")} admin={session.user.role === "SUPER_ADMIN"} />
      </PageHeader>
      <div className="oml-g2 st-account">
        <section className="oml-card">
          <AccountPhoto user={{ name, email: u.email, photo: u.profilePhoto }} desde={t("since", { when: fmtData(locale).format(u.createdAt) })} />
          <ProfileForm nome={name} email={u.email} />
        </section>
        <div className="oml-col st-account-side">
          <section className="oml-card">
            <PreferencesForm emailNotifications={u.emailNotifications} />
          </section>
        </div>
      </div>
      <details className="oml-fold oml-fold-box">
        <summary>{t("delete")}</summary>
        <DeleteAccountForm dono={can(readRole(u.role), "gerirEquipe")} plan={plan} />
      </details>
    </div>
  );
}
