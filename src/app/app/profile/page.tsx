import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { CategoriesFrame } from "@/features/categories/categories-card";
import { storedCategories } from "@/features/categories/compare";
import { CategoriesSection } from "@/features/categories/section";
import { buildCard } from "@/features/gbp/card";
import { readPanel } from "@/features/gbp/record";
import { auditProfile } from "@/features/health/health";
import { readLatestReading } from "@/features/health/store";
import type { Translate } from "@/features/health/types";
import { businessStage } from "@/features/profile/board-data";
import { LiveBoard, StoredBoard } from "@/features/profile/board-section";
import { Identifiers, NoProfile } from "@/features/profile/card";
import { ProfileFormFields } from "@/features/profile/form";
import { profileFormTexts } from "@/features/profile/form-copy";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { auth } from "@/platform/auth/auth";
import { requireUser } from "@/platform/auth/session";
import { prisma } from "@/platform/db/prisma";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/categories/profile-categories.css";
import "@/features/description-writer/description-writer.css";
import "@/features/engines/engine.css";
import "@/features/home/dashboard.css";
import "@/features/profile-edit/profile-edit.css";
import "@/features/profile/profile.css";
import "@/features/profile/board.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profile")) } };
}

export const dynamic = "force-dynamic";

export default async function IdentityPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/profile", await searchParams);
  if (screen.notice) return screen.notice;
  const user = await requireUser();
  const { business } = screen;
  const [tt, locale, account, panel, googleAccounts, session, scope] = await Promise.all([
    getTranslations("app.profile"),
    getLocale(),
    prisma.account.findUnique({ where: { id: user.accountId }, select: { name: true } }),
    readPanel(user.accountId, business?.id ?? null),
    prisma.connectedAccount.count({ where: { accountId: user.accountId, network: "GOOGLE_BUSINESS" } }),
    auth(),
    currentScope(),
  ]);
  const t = tt as unknown as Translate;
  const { profile } = panel;
  const role = session?.user?.role;
  const canEdit = role === "CLIENT_ADMIN" || role === "SUPER_ADMIN";
  const canWrite = canEdit && (scope ? can(scope.papel, "escrever") : false);
  const canAdd = scope ? can(scope.papel, "gerirConta") : false;
  const form = profileFormTexts(t, !!profile);

  if (!profile || !business) {
    return (
      <div className="oml-page profile-oml">
        <PageHeader title={t("title")} lede={t("lede")} />
        <NoProfile t={t} manage={googleAccounts > 0 && canAdd} />
        {canAdd ? <ProfileFormFields initialName={account?.name ?? ""} t={form} /> : null}
      </div>
    );
  }

  const [latest, stage] = await Promise.all([readLatestReading(user.accountId, profile.id), businessStage(user.accountId, profile.id)]);
  const card = buildCard(profile, latest ? { lidaEm: latest.readAt, nota: auditProfile(latest.profile).nota, perfil: latest.profile } : null);
  const saved = card.categoria?.valor ?? null;
  const source = { business, card, reading: latest?.profile ?? null, stage, canEdit: canWrite };

  return (
    <div className="oml-page profile-oml">
      <PageHeader title={t("title")} lede={t("boardLede")}>
        <BusinessSelect />
        {card.linkMaps ? (
          <a className="oml-btn2" href={card.linkMaps} target="_blank" rel="noopener noreferrer" aria-label={t("openMaps", { name: card.nome })}>
            <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("openMapsShort")}
          </a>
        ) : null}
      </PageHeader>

      {card.cidade === null ? (
        <p className="oml-notice" data-tone="warn" data-profile="no-city">
          {t("cityMissing")}
        </p>
      ) : null}

      <Suspense key={`board-${profile.id}`} fallback={<StoredBoard {...source} />}>
        <LiveBoard accountId={user.accountId} {...source} />
      </Suspense>

      <Suspense key={`categories-${profile.id}`} fallback={<CategoriesFrame own={storedCategories(saved, false).list} busy />}>
        <CategoriesSection accountId={user.accountId} profileId={profile.id} businessName={profile.nome} saved={saved} canEdit={canWrite} />
      </Suspense>

      <div className="oml-col profile-folds">
        {canAdd ? (
          <details className="profile-fold">
            <summary>{form.titulo}</summary>
            <div className="profile-fold-body">
              <ProfileFormFields initialName={account?.name ?? ""} t={form} embedded />
            </div>
          </details>
        ) : null}
        <Identifiers cartao={card} t={t} locale={locale} />
        {business.googleLocation ? (
          <Link className="profile-history" href={`/app/profile-protection/${profile.id}`}>
            {t("editHistory")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
