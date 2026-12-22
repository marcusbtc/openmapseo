import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import Link from "next/link";

import { userIsAdmin } from "@/features/admin/admin-access";
import { extensionOpen } from "@/features/extension/access";
import { PURCHASE_PATH } from "@/features/billing/purchase";
import { accountHasPaid } from "@/features/paywall/store";
import { issueForAccount } from "@/features/extension/connect";
import { requireUser } from "@/platform/auth/session";
import { screenTitle } from "@/demo/health";

import { AccountTabs } from "@/features/account/tabs";

import { CopyCode } from "@/features/extension/copy-code";
import { PageHeader } from "@/ui/app/page-header";
import "@/features/extension/extension.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.extension");
  return { title: { absolute: screenTitle(t("title")) } };
}

export default async function ExtensionPage() {
  const [user, t, ta] = await Promise.all([requireUser(), getTranslations("app.extension"), getTranslations("app.telas.account")]);
  const [admin, paid] = await Promise.all([userIsAdmin(), accountHasPaid(user.accountId)]);
  const tabs = <AccountTabs atual="/app/extension" conta={ta("title")} ajustes={ta("settings")} extensao={ta("extension")} aria={ta("aria")} admin={admin} />;

  if (!extensionOpen({ admin, paid })) {
    return (
      <div className="oml-page">
        <PageHeader title={t("title")} lede={t("lede")}>
          {tabs}
        </PageHeader>
        <section className="oml-card cx-extension-install" aria-labelledby="extension-locked-title">
          <h2 className="oml-h2" id="extension-locked-title">
            {t("lockedTitle")}
          </h2>
          <p className="oml-p">{t("lockedLede")}</p>
          <Link className="oml-btn" href={PURCHASE_PATH}>
            {t("lockedButton")}
          </Link>
        </section>
      </div>
    );
  }

  const code = await issueForAccount(user.accountId);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        {tabs}
      </PageHeader>

      <section className="oml-card cx-extension-install" aria-labelledby="extension-install-title">
        <h2 className="oml-h2" id="extension-install-title">
          {t("installTitle")}
        </h2>
        <p className="oml-p">{t("installLede")}</p>
        <ol className="cx-extension-steps">
          <li>{t("step1")}</li>
          <li>{t("step2")}</li>
          <li>{t("step3")}</li>
          <li>{t("step4")}</li>
        </ol>
        <a className={code.ok ? "oml-btn2" : "oml-btn"} href="/api/extension-download" download>
          {t("download")}
        </a>
      </section>

      <section className="oml-card" aria-labelledby="extension-code-title">
        <h2 className="oml-h2" id="extension-code-title">
          {t("codeTitle")}
        </h2>
        {code.ok ? (
          <>
            <textarea id="extension-code" className="oml-in oml-mono cx-extension-token" readOnly rows={5} value={code.token} aria-labelledby="extension-code-title" />
            <CopyCode target="extension-code" label={t("copyButton")} copied={t("copied")} failed={t("copyFailed")} />
          </>
        ) : (
          <p className="oml-notice" data-tone="warn" role="note">
            {t("missing")}
          </p>
        )}
      </section>
    </div>
  );
}
