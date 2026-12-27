import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { screenTitle } from "@/demo/health";
import { AccessPanel } from "@/features/account/access-panel";
import { AccountLinks } from "@/features/account/account-links";
import { CreditPanel } from "@/features/account/credit-panel";
import { DeleteAccountForm } from "@/features/account/forms";
import { Identity } from "@/features/account/identity";
import { readAccountOverview } from "@/features/account/overview";
import { Preferences } from "@/features/account/preferences";
import { AccountTabs } from "@/features/account/tabs";
import { spendsCredits } from "@/features/gbp/balance";
import { can } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import { auth } from "@/platform/auth/auth";
import { db } from "@/platform/db/db";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/styles/settings.css";
import "@/features/account/my-account.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("account")) } };
}

export default async function MyAccountPage() {
  const [session, scope] = await Promise.all([auth(), currentScope()]);
  if (!session?.user?.id || !scope) redirect("/login");
  const [user, overview, t, team, locale] = await Promise.all([
    db.user.findUnique({ where: { id: scope.userId }, select: { name: true, lastName: true, email: true, profilePhoto: true, createdAt: true, emailNotifications: true } }),
    readAccountOverview(scope),
    getTranslations("app.telas.account"),
    getTranslations("app.equipe"),
    getLocale(),
  ]);
  if (!user) redirect("/login");
  const name = [user.name, user.lastName].filter(Boolean).join(" ");
  const since = t("since", { when: dateFormatter(locale, { month: "long", year: "numeric" }).format(user.createdAt) });
  const role = team(`role.${scope.role}`);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <AccountTabs current="/app/account" account={t("title")} settings={t("settings")} extension={t("extension")} aria={t("aria")} admin={session.user.role === "SUPER_ADMIN"} />
      </PageHeader>
      <div className="ma-hero">
        <Identity user={{ name, email: user.email, photo: user.profilePhoto }}>
          <p className="ma-since">{overview.credits ? `${role} · ${since}` : since}</p>
        </Identity>
        <div className="ma-stage">{overview.credits ? <CreditPanel credits={overview.credits} /> : <AccessPanel role={scope.role} unlimited={!spendsCredits()} />}</div>
      </div>
      <div className="oml-g2 oml-g-stack">
        <Preferences emailNotifications={user.emailNotifications} alertEmails={overview.alertEmails} emailPrice={overview.alertEmailPrice} />
        <AccountLinks overview={overview} />
      </div>
      <details className="oml-fold oml-fold-box">
        <summary>{t("delete")}</summary>
        <DeleteAccountForm dono={can(scope.role, "gerirEquipe")} plan={overview.plan} />
      </details>
    </div>
  );
}
