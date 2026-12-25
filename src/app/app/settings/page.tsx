import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";

import { screenTitle } from "@/demo/health";
import { AccountTabs } from "@/features/account/tabs";
import { blockUnlessAdmin } from "@/features/admin/admin-access";
import { readNotice } from "@/features/connections/connect-route";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { HostedCard } from "@/features/hosted/card";
import { OrHosted } from "@/features/hosted/offer";
import { readHostedView } from "@/features/hosted/view";
import { AiConnection } from "@/features/settings/ai-connection";
import { ElsewhereCard } from "@/features/settings/elsewhere-card";
import { InstallCard } from "@/features/settings/install-card";
import { group, provider } from "@/features/settings/integration-catalog";
import { IntegrationForm } from "@/features/settings/integration-form";
import { ServerSetup } from "@/features/settings/server-setup";
import { ServiceBoard, serviceDialog } from "@/features/settings/service-board";
import { listServices, type ServiceState } from "@/features/settings/services";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { textAi } from "@/platform/ai/saved";
import type { AiConfig } from "@/platform/ai/text";
import { requireUser } from "@/platform/auth/session";
import { generalConfig, integrationSummary, publicUrl } from "@/platform/config";
import { appSecretIgnored } from "@/platform/crypto/secret";
import { dataForSeoCredentials } from "@/platform/dataforseo/client";
import { db, isSqlite } from "@/platform/db/db";
import { emailReady } from "@/platform/email";
import { usesHosted } from "@/platform/hosted/state";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/styles/settings.css";
import "@/features/settings/settings-screen.css";
import "@/features/hosted/hosted.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("settings")) } };
}

export const dynamic = "force-dynamic";

function dataInUse(): ServiceState["data"] {
  if (!dataForSeoCredentials()) return null;
  return usesHosted("data") ? "hosted" : "own";
}

function aiInUse(ai: AiConfig | null): ServiceState["ai"] {
  if (!ai) return null;
  return ai.provider === "openmapseo" ? "hosted" : { name: provider("ai", ai.provider)?.name ?? ai.provider, model: ai.model };
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const me = await requireUser();
  await blockUnlessAdmin();
  const hosted = await readHostedView();
  const [{ r }, account, general, address, summary, ai, email, people] = await Promise.all([
    searchParams,
    db.account.findUnique({ where: { id: me.accountId }, select: { name: true } }),
    generalConfig(),
    publicUrl(),
    integrationSummary(),
    textAi(),
    emailReady(),
    db.user.count({ where: { accountId: me.accountId } }),
  ]);
  const t = await getTranslations("app.telas.settings");
  const ta = await getTranslations("app.telas.account");
  const resend = group("email").providers[0];
  const savedEmail = summary.email?.providers[resend.id];
  const services = listServices({ google: isOAuthEnabled("google-empresa"), data: dataInUse(), ai: aiInUse(ai), email });
  const notice = readNotice(r);

  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")}>
        <AccountTabs atual="/app/settings" conta={ta("title")} ajustes={ta("settings")} extensao={ta("extension")} aria={ta("aria")} admin />
      </PageHeader>

      {appSecretIgnored() ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {t("shortSecret")}
        </p>
      ) : null}

      {notice ? (
        <p className="oml-notice" data-tone={notice.ok ? "ok" : "bad"} role={notice.ok ? "status" : "alert"}>
          {notice.message}
        </p>
      ) : null}

      <ServiceBoard services={services} />

      <div className="oml-g2 set-cards">
        <div className="hs-stack">
          {hosted ? <HostedCard view={hosted} /> : null}
          <InstallCard company={account?.name ?? ""} address={address} savedAddress={general.appUrl} sqlite={isSqlite()} />
        </div>
        <ElsewhereCard people={people} />
      </div>

      <SettingsDialog id={serviceDialog("google")} title={t("service.google.turnOn")}>
        <ServerSetup service="google" />
      </SettingsDialog>
      <SettingsDialog id={serviceDialog("data")} title={t("service.data.turnOn")}>
        <OrHosted view={hosted} own="ownData">
          <ServerSetup service="data" />
        </OrHosted>
      </SettingsDialog>
      <SettingsDialog id={serviceDialog("ai")} title={t("service.ai.name")}>
        <OrHosted view={hosted} own="ownAi">
          <AiConnection providers={group("ai").providers} saved={summary.ai} inUse={ai?.provider ?? null} />
        </OrHosted>
      </SettingsDialog>
      <SettingsDialog id={serviceDialog("email")} title={t("service.email.name")}>
        {email && !savedEmail ? <p className="oml-s">{t("emailFromServer")}</p> : null}
        <IntegrationForm group="email" provider={resend} summary={savedEmail} />
      </SettingsDialog>
    </div>
  );
}
