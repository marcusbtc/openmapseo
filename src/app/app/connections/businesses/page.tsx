import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { BusinessPicker } from "@/features/businesses/picker";
import { dateTime } from "@/features/health/screen";
import { screenTitle } from "@/demo/health";
import { auth } from "@/platform/auth/auth";
import { listConnections } from "@/features/connections/accounts";
import { readAccountStatus, type GoogleAccountsView } from "@/platform/google-business/account-status-store";
import { readList } from "@/platform/google-business/locations-store";
import { isOAuthEnabled } from "@/features/connections/oauth";
import { GoogleAccountsCard, type AccountsCardData } from "@/features/businesses/google-accounts";

import { refreshStaleBusinessesAction, updateBusinessesAction, saveBusinessesAction } from "@/features/businesses/actions";
import { context } from "@/platform/app-context";

import "@/features/businesses/picker.css";
import { routeGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("businesses")) } };
}

export const dynamic = "force-dynamic";

function cardData(view: GoogleAccountsView, locale: string): AccountsCardData {
  return {
    email: view.email,
    listedAt: view.listedAt ? dateTime(view.listedAt, locale) : null,
    listError: view.listError,
    accounts: view.accounts.map((a) => ({ ...a, readAt: a.readAt ? dateTime(a.readAt, locale) : null })),
    invitations: view.invitations.map(({ name, targetName, address }) => ({ name, targetName, address })),
  };
}

export default async function BusinessesPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const lockout = await routeGuard("/app/connections/businesses");
  if (lockout) return lockout;
  const c = await context();
  if (!c || !c.accountId) return null;
  const accountId = c.accountId;
  const [t, locale, session, connections, sp] = await Promise.all([getTranslations("app.empresas"), getLocale(), auth(), listConnections(accountId), searchParams]);
  const role = session?.user?.role;
  const canEdit = role === "CLIENT_ADMIN" || role === "SUPER_ADMIN";
  const connection = connections.find((x) => x.network === "GOOGLE_BUSINESS") ?? null;

  const top = (
    <PageHeader title={t("title")} lede={`${t("lede")} ${t("readOnly")}`}>
      <Link className="oml-btn2" href="/app/connections">
        {t("backToConnections")}
      </Link>
    </PageHeader>
  );

  if (!connection) {
    return (
      <div className="oml-page biz-oml-page">
        {top}
        <section className="oml-empty" aria-labelledby="emp-sem-conexao" data-businesses="no-connection">
          <h2 className="oml-h3" id="emp-sem-conexao">
            {t("notConnectedTitle")}
          </h2>
          <p className="oml-s">{t("notConnectedBody")}</p>
          <Link className="oml-btn" href="/app/connections">
            {t("openConnections")}
          </Link>
        </section>
      </div>
    );
  }

  const [list, view] = await Promise.all([readList(accountId), readAccountStatus(accountId)]);
  const expired = !connection.verifiedAt;
  const reconnectHref = isOAuthEnabled("google-empresa") ? "/api/app/connect/google-empresa" : "/app/connections";
  const accountsCard = (
    <GoogleAccountsCard
      data={cardData(view, locale)}
      canEdit={canEdit}
      expired={expired}
      reconnectHref={reconnectHref}
      stale={canEdit && !expired && view.stale}
      refresh={updateBusinessesAction}
      refreshStale={refreshStaleBusinessesAction}
    />
  );

  if (expired) {
    return (
      <div className="oml-page biz-oml-page">
        {top}
        <section className="oml-empty" aria-labelledby="emp-expirado" data-businesses="expired">
          <h2 className="oml-h3" id="emp-expirado">
            {t("expiredTitle")}
          </h2>
          <p className="oml-s">{t("expiredBody")}</p>
          {canEdit ? (
            <a className="oml-btn" href={reconnectHref}>
              {t("reconnect")}
            </a>
          ) : null}
        </section>
        {accountsCard}
      </div>
    );
  }

  if (list.locais.length === 0) {
    const readWithoutErrors = !!view.listedAt && !view.listError && view.accounts.every((a) => !a.error);
    return (
      <div className="oml-page biz-oml-page">
        {top}
        {readWithoutErrors ? (
          <section className="oml-empty" aria-labelledby="emp-vazio" data-businesses="empty">
            <h2 className="oml-h3" id="emp-vazio">
              {t("noneTitle")}
            </h2>
            <p className="oml-s">{t("noneBody")}</p>
          </section>
        ) : null}
        {accountsCard}
      </div>
    );
  }

  return (
    <div className="oml-page biz-oml-page">
      {top}
      {accountsCard}
      <section className="biz-oml-body" aria-label={t("title")}>
        <BusinessPicker
          locais={list.locais.map(({ id, contaGoogle, contaNome, contaTipo, title, endereco, city, category, verificada, fechada, selecionada }) => ({
            id,
            contaGoogle,
            contaNome,
            contaTipo,
            title,
            endereco,
            city,
            category,
            verificada,
            fechada,
            selecionada,
          }))}
          listedAt={list.listedAt ? dateTime(list.listedAt, locale) : null}
          podeEditar={canEdit}
          primeiraVez={list.usedItems === 0 || sp.new === "1"}
          listNotice={null}
          save={saveBusinessesAction}
        />
      </section>
    </div>
  );
}
