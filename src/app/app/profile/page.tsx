import { Activity, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import type { PageQuery } from "@/features/businesses/address";
import { ProfileCard, Identifiers, NoProfile } from "@/features/profile/card";
import { CreditsFold } from "@/features/profile/credits-fold";
import { NumberTiles } from "@/features/profile/number-tiles";
import { GoogleListing } from "@/features/profile/google-listing";
import { ProfileFormFields } from "@/features/profile/form";
import { profileFormTexts } from "@/features/profile/form-copy";
import "@/features/profile/profile.css";
import "@/features/profile-edit/profile-edit.css";
import "@/features/engines/engine.css";
import "@/features/categories/profile-categories.css";
import { CategoriesFrame } from "@/features/categories/categories-card";
import { storedCategories } from "@/features/categories/compare";
import { CategoriesSection } from "@/features/categories/section";
import { ProfileEditHistory } from "@/features/profile-edit/history";
import { ProfileFieldsSection } from "@/features/profile-edit/section";
import { DescriptionWriterSection } from "@/features/description-writer/section";
import "@/features/description-writer/description-writer.css";
import { Attributes, Description, type ParsedDetails, Photos, Hours, NoDetails, Services } from "@/features/profile/overview";
import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";
import { buildCard } from "@/features/gbp/card";
import { readPanel } from "@/features/gbp/record";
import { currentScope } from "@/features/team/scope";
import { can } from "@/features/team/roles";
import { prisma } from "@/platform/db/prisma";
import { readLatestReading } from "@/features/health/store";
import { auditProfile } from "@/features/health/health";
import { auth } from "@/platform/auth/auth";
import { requireUser } from "@/platform/auth/session";

import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profile")) } };
}

export const dynamic = "force-dynamic";

export default async function IdentityPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/profile", await searchParams);
  if (screen.notice) return screen.notice;
  const user = await requireUser();
  const [tt, tstat, locale, account, panel, comGoogle, session] = await Promise.all([
    getTranslations("app.profile"),
    getTranslations("app.status"),
    getLocale(),
    prisma.account.findUnique({ where: { id: user.accountId }, select: { name: true } }),
    readPanel(user.accountId, screen.business?.id ?? null),
    prisma.connectedAccount.count({ where: { accountId: user.accountId, network: "GOOGLE_BUSINESS" } }),
    auth(),
  ]);
  const scope = await currentScope();
  const role = session?.user?.role;
  const t = tt as unknown as Translate;
  const ts = tstat as unknown as Translate;
  const { profile } = panel;
  const latest = profile ? await readLatestReading(user.accountId, profile.id) : null;
  const audit = latest ? auditProfile(latest.profile) : null;
  const card = profile ? buildCard(profile, latest && audit ? { lidaEm: latest.readAt, nota: audit.nota, perfil: latest.profile } : null) : null;

  const form = profileFormTexts(t, !!profile);

  const details: ParsedDetails | null =
    latest && audit ? { perfil: latest.profile, states: Object.fromEntries(audit.items.map((i) => [i.id, i.estado])) } : null;
  const canEdit = role === "CLIENT_ADMIN" || role === "SUPER_ADMIN";
  const canWrite = canEdit && (scope ? can(scope.papel, "escrever") : false);
  const canAdd = scope ? can(scope.papel, "gerirConta") : false;
  const googleListing = screen.business ? (
    <Suspense key={`google-${screen.business.id}`} fallback={null}>
      <GoogleListing accountId={user.accountId} business={screen.business} podeEditar={canWrite} />
    </Suspense>
  ) : null;
  const credits = <CreditsFold t={t} balance={panel.balance} />;

  if (!profile || !card) {
    return (
      <div className="oml-page profile-oml">
        <PageHeader title={t("title")} lede={t("lede")} />
        <NoProfile t={t} manage={comGoogle > 0 && canAdd} />
        {canAdd ? <ProfileFormFields initialName={account?.name ?? ""} t={form} /> : null}
        {credits}
      </div>
    );
  }

  const reading = card.leitura;
  const saved = card.categoria?.valor ?? null;
  const sub = [card.cidade, card.categoria?.valor.principal].filter(Boolean).join(" · ");
  const claimed = card.reivindicado ? (card.reivindicado.valor ? t("rowClaimed") : null) : null;

  return (
    <div className="oml-page profile-oml">
      <PageHeader
        title={card.nome}
        lede={
          <>
            {sub || t("cityUnset")}
            {claimed ? ` · ${claimed}` : null}
          </>
        }
      >
        <BusinessSelect />
        {card.linkMaps ? (
          <a className="oml-btn2" href={card.linkMaps} target="_blank" rel="noopener noreferrer" aria-label={t("openMaps", { name: card.nome })}>
            <ExternalLink size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("openMapsShort")}
          </a>
        ) : null}
        {reading ? (
          <Link className="oml-btn" href="/app/health">
            <Activity size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("seeHealth")}
          </Link>
        ) : null}
      </PageHeader>

      <NumberTiles card={card} t={t} locale={locale} />

      {details ? null : <NoDetails t={t} />}

      <Suspense key={`categories-${profile.id}`} fallback={<CategoriesFrame own={storedCategories(saved, false).list} busy />}>
        <CategoriesSection accountId={user.accountId} profileId={profile.id} businessName={profile.nome} saved={saved} canEdit={canWrite} />
      </Suspense>

      <div className="oml-g2 profile-top-aligned">
        <div className="oml-col profile-column">
          <ProfileCard cartao={card} t={t} ts={ts} locale={locale} />
          {details ? <Description d={details} t={t} ts={ts} /> : null}
        </div>
        {details ? (
          <div className="oml-col profile-column">
            <Hours d={details} t={t} ts={ts} />
            <Photos d={details} t={t} ts={ts} />
            <Services d={details} t={t} ts={ts} />
            <Attributes d={details} t={t} ts={ts} locale={locale} />
          </div>
        ) : null}
      </div>

      <Suspense key={`fields-${profile.id}`} fallback={null}>
        <ProfileFieldsSection accountId={user.accountId} profileId={profile.id} canEdit={canWrite} />
      </Suspense>

      <Suspense key={`description-${profile.id}`} fallback={null}>
        <DescriptionWriterSection accountId={user.accountId} profileId={profile.id} canEdit={canWrite} />
      </Suspense>

      {googleListing}

      <div className="oml-col profile-folds">
        <ProfileEditHistory accountId={user.accountId} profileId={profile.id} />
        {canAdd ? (
          <details className="profile-fold">
            <summary>{form.titulo}</summary>
            <div className="profile-fold-body">
              <ProfileFormFields initialName={account?.name ?? ""} t={form} embedded />
            </div>
          </details>
        ) : null}
        {credits}
        <Identifiers cartao={card} t={t} locale={locale} />
      </div>
    </div>
  );
}
