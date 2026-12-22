import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";

import { PageHeader } from "@/ui/app/page-header";
import { Expandable, RemoveButton, SettingsField, SettingsForm } from "@/features/settings/settings-form";
import { AiConnection } from "@/features/settings/ai-connection";
import { IntegrationForm } from "@/features/settings/integration-form";
import { Avatar } from "@/ui/app/account-menu";
import { blockUnlessAdmin } from "@/features/admin/admin-access";
import { group, provider } from "@/features/settings/integration-catalog";
import { textAi } from "@/platform/ai/saved";
import { generalConfig, publicUrl, integrationSummary } from "@/platform/config";
import { db, isSqlite } from "@/platform/db/db";
import { requireUser } from "@/platform/auth/session";

import { AccountTabs } from "@/features/account/tabs";
import { addPersonAction, removePersonAction, saveSystemAction, saveProfileAction } from "@/features/settings/actions";

import "@/ui/styles/settings.css";
import { ProtectedEmailText } from "@/features/site/protected-email";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("settings")) } };
}

export const dynamic = "force-dynamic";

export default async function Settings() {
  const me = await requireUser();
  await blockUnlessAdmin();
  const [account, general, base, summary, ai, people, photo] = await Promise.all([
    db.account.findUnique({ where: { id: me.accountId }, select: { name: true } }),
    generalConfig(),
    publicUrl(),
    integrationSummary(),
    textAi(),
    db.user.findMany({ where: { accountId: me.accountId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, profilePhoto: true } }),
    db.user.findUnique({ where: { id: me.id }, select: { profilePhoto: true } }),
  ]);
  const t = await getTranslations("app.telas.settings");
  const ti = await getTranslations("app.telas.integrations");
  const ta = await getTranslations("app.telas.account");
  const address = general.appUrl || base + " (" + t("discovered") + ")";
  const email = group("email").providers[0];
  const emailOn = Boolean(summary.email?.active);
  const aiName = ai ? (provider("ai", ai.provider)?.name ?? ai.provider) : "";
  const businessSummary = (account?.name ?? t("noName")) + " · " + address;

  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")}>
        <AccountTabs atual="/app/settings" conta={ta("title")} ajustes={ta("settings")} extensao={ta("extension")} aria={ta("aria")} admin />
      </PageHeader>

      <div className="oml-row">
        <Avatar u={{ name: me.nome, email: me.email, photo: photo?.profilePhoto ?? null }} size={56} />
        <div className="oml-col st-who">
          <span className="oml-h2">{me.nome}</span>
          <ProtectedEmailText className="oml-s" address={me.email} />
        </div>
      </div>

      <section className="oml-card" aria-labelledby="st-you">
        <h2 id="st-you" className="oml-h2">{t("you")}</h2>
        <div>
          <Expandable
            title={t("nameEmail")}
            summary={`${me.nome} · ${me.email}`}
            summaryNode={
              <>
                {me.nome} · <ProtectedEmailText address={me.email} />
              </>
            }
          >
            <SettingsForm action={saveProfileAction} button={t("save")} secondary>
              <div className="st-form-grid">
                <SettingsField label={t("name")} name="name" defaultValue={me.nome} autoComplete="name" />
                <SettingsField label={t("accessEmail")} type="email" value={me.email} readOnly hint={t("signInEmailHint")} />
              </div>
            </SettingsForm>
          </Expandable>
        </div>
      </section>

      <section className="oml-card" aria-labelledby="st-company">
        <h2 id="st-company" className="oml-h2">{t("company")}</h2>
        <div>
          <Expandable title={t("nameAddress")} summary={businessSummary}>
            <SettingsForm action={saveSystemAction} button={t("save")} secondary>
              <div className="st-form-grid">
                <SettingsField label={t("companyName")} name="company" defaultValue={account?.name ?? ""} hint={t("companyHint")} />
                <SettingsField label={t("publicAddress")} name="appUrl" defaultValue={general.appUrl} placeholder="https://openmapseo.example.com" hint={t("publicHint")} />
              </div>
            </SettingsForm>
          </Expandable>
          <div className="st-row st-row--fixed">
            <span>{t("database")}</span>
            <span className="oml-s">
              {isSqlite() ? t("sqlite") : t("postgres")} {t("dbHint")}
            </span>
          </div>
        </div>
      </section>

      <section className="oml-card" aria-labelledby="st-system">
        <div className="oml-col st-title">
          <h2 id="st-system" className="oml-h2">{t("system")}</h2>
          <p className="oml-s">{t("systemHint")}</p>
        </div>
        <div>
          <Expandable title={ti("ai.name")} summary={ai ? `${t("on")} · ${aiName}` : ti("ai.summary")} action={ai ? t("edit") : t("connect")}>
            <AiConnection providers={group("ai").providers} saved={summary.ai} inUse={ai?.provider ?? null} />
          </Expandable>
          <Expandable title={ti("email.name")} summary={emailOn ? `${t("on")} · ${ti("email.summary")}` : ti("email.summary")} action={emailOn ? t("edit") : t("connect")}>
            <IntegrationForm group="email" provider={email} summary={summary.email?.providers[email.id]} />
          </Expandable>
        </div>
      </section>

      <section className="oml-card" aria-labelledby="st-people">
        <h2 id="st-people" className="oml-h2">{t("people")}</h2>
        <ul className="st-list">
          {people.map((p) => (
            <li key={p.id} className="oml-li st-person">
              <Avatar u={{ name: p.name, email: p.email, photo: p.profilePhoto }} size={40} />
              <span className="st-person-who">
                <span>
                  {p.name} {p.id === me.id ? <span className="oml-tag">{t("youBadge")}</span> : null}
                </span>
                <ProtectedEmailText className="oml-s" address={p.email} />
              </span>
              {p.id === me.id ? null : <RemoveButton action={removePersonAction.bind(null, p.id)} name={p.name.split(" ")[0]} />}
            </li>
          ))}
        </ul>
        <div className="oml-soft">
          <span className="oml-h3">{t("addPerson")}</span>
          <span className="oml-s">{t("addHint")}</span>
          <SettingsForm action={addPersonAction} button={t("add")} resetOnSuccess>
            <div className="st-form-grid">
              <SettingsField label={t("name")} name="name" />
              <SettingsField label={t("accessEmail")} name="email" type="email" />
            </div>
          </SettingsForm>
        </div>
      </section>
    </div>
  );
}
