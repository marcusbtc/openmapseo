import { Activity, CheckCircle2, ExternalLink, Star } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { PrimaryPicker } from "@/features/businesses/main-business";
import { ProfileCard, Identifiers, NoProfile, LatestReading } from "@/features/profile/card";
import { GoogleListing } from "@/features/profile/google-listing";
import { ProfileFormFields } from "@/features/profile/form";
import { profileFormTexts } from "@/features/profile/form-copy";
import "@/features/businesses/businesses.css";
import "@/features/profile/profile.css";
import "@/features/profile-edit/profile-edit.css";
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
import { can, sees } from "@/features/team/roles";
import { prisma } from "@/platform/db/prisma";
import { readLatestReading } from "@/features/health/store";
import { auditProfile } from "@/features/health/health";
import { auth } from "@/platform/auth/auth";
import { requireUser } from "@/platform/auth/session";

import { setPrimaryAction } from "@/features/businesses/actions";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";
import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profile")) } };
}

export const dynamic = "force-dynamic";

export default async function IdentityPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const user = await requireUser();
  const [tt, tstat, locale, account, panel, comGoogle, session] = await Promise.all([
    getTranslations("app.profile"),
    getTranslations("app.status"),
    getLocale(),
    prisma.account.findUnique({ where: { id: user.accountId }, select: { name: true } }),
    readPanel(user.accountId),
    prisma.connectedAccount.count({ where: { accountId: user.accountId, network: "GOOGLE_BUSINESS" } }),
    auth(),
  ]);
  const scope = await currentScope();
  const role = session?.user?.role;
  const t = tt as unknown as Translate;
  const ts = tstat as unknown as Translate;
  const real = panel.perfis.find((p) => p.favorite) ?? panel.perfis[0] ?? null;
  const profile = real;
  const latest = real ? await readLatestReading(user.accountId, real.id) : null;
  const audit = latest ? auditProfile(latest.profile) : null;
  const card = profile ? buildCard(profile, latest && audit ? { lidaEm: latest.readAt, nota: audit.nota, perfil: latest.profile } : null) : null;

  const form = profileFormTexts(t, !!real);

  const details: ParsedDetails | null =
    latest && audit ? { perfil: latest.profile, states: Object.fromEntries(audit.items.map((i) => [i.id, i.estado])) } : null;
  const canEdit = role === "CLIENT_ADMIN" || role === "SUPER_ADMIN";
  const canWrite = canEdit && (scope ? can(scope.papel, "escrever") : false);
  const selector = (
    <PrimaryPicker
      options={panel.perfis.filter((p) => sees(scope?.perfis ?? null, p.id)).map((p) => ({ id: p.id, nome: p.nome, cidade: p.cidade }))}
      atual={real?.id ?? ""}
      swap={setPrimaryAction}
      podeEditar={canEdit}
      comGoogle={comGoogle > 0}
    />
  );
  const googleListing = (
    <Suspense fallback={null}>
      <GoogleListing accountId={user.accountId} podeEditar={canEdit} />
    </Suspense>
  );
  const credits = (
    <WhenBilling>
      <details className="profile-fold">
        <summary>{t("creditsTitle")}</summary>
        <div className="profile-fold-body profile-credits" id="credits" data-profile="credits">
          <p className="oml-s">
            {t("balance", { n: panel.balance })} · {t("creditsNote")}
          </p>
          <Link className="oml-btn2 oml-sm" href={PURCHASE_PATH}>
            {t("creditsBuy")}
          </Link>
        </div>
      </details>
    </WhenBilling>
  );

  if (!profile || !card) {
    return (
      <div className="oml-page profile-oml">
        <PageHeader title={t("title")} lede={t("lede")}>
          {selector}
        </PageHeader>
        <NoProfile t={t} manage={comGoogle > 0} />
        <ProfileFormFields initialName={account?.name ?? ""} t={form} />
        {credits}
      </div>
    );
  }

  const reading = card.leitura;
  const filled = reading?.count ?? card.count;
  const filledTotal = filled.ok + filled.parcial + filled.falta;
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
        {selector}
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

      <div className="oml-g4">
        {card.nota ? (
          <section className="oml-tile" aria-labelledby="perfil-nota-titulo" data-profile="rating">
            <div className="oml-tile-head">
              <h2 className="oml-s profile-tile-title" id="perfil-nota-titulo">
                {t("rowRating")}
              </h2>
              <span className="oml-tile-icon" aria-hidden="true">
                <Star size={15} strokeWidth={1.8} />
              </span>
            </div>
            <p className="oml-num profile-num">
              <strong>{card.nota.valor.valor.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
            </p>
            <p className="oml-s">{t("reviewsCount", { n: card.nota.valor.total })}</p>
          </section>
        ) : null}
        <LatestReading cartao={card} t={t} locale={locale} />
        <section className="oml-tile" aria-labelledby="perfil-preenchido-titulo" data-profile="filled">
          <div className="oml-tile-head">
            <h2 className="oml-s profile-tile-title" id="perfil-preenchido-titulo">
              {t("tileFilled")}
            </h2>
            <span className="oml-tile-icon" aria-hidden="true">
              <CheckCircle2 size={15} strokeWidth={1.8} />
            </span>
          </div>
          <p className="oml-num profile-num">
            <strong>{t("filledValue", { ok: filled.ok, total: filledTotal })}</strong>
          </p>
          <p className="oml-s">{t("filledOpen", { n: filled.parcial + filled.falta })}</p>
        </section>
      </div>

      {details ? null : <NoDetails t={t} />}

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

      <Suspense fallback={null}>
        <ProfileFieldsSection accountId={user.accountId} profileId={profile.id} canEdit={canWrite} />
      </Suspense>

      <Suspense fallback={null}>
        <DescriptionWriterSection accountId={user.accountId} profileId={profile.id} canEdit={canWrite} />
      </Suspense>

      {googleListing}

      <div className="oml-col profile-folds">
        <ProfileEditHistory accountId={user.accountId} profileId={profile.id} />
        <details className="profile-fold">
          <summary>{form.titulo}</summary>
          <div className="profile-fold-body">
            <ProfileFormFields initialName={account?.name ?? ""} t={form} embedded />
          </div>
        </details>
        {credits}
        <Identifiers cartao={card} t={t} locale={locale} />
      </div>
    </div>
  );
}
