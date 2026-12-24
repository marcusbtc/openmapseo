import { getTranslations } from "next-intl/server";

import { saveSystemAction } from "@/features/settings/actions";
import { OpenDialog, SettingsDialog } from "@/features/settings/settings-dialog";
import { SettingsField, SettingsForm } from "@/features/settings/settings-form";

const DIALOG = "set-install";

export async function InstallCard({ company, address, savedAddress, sqlite }: { company: string; address: string; savedAddress: string; sqlite: boolean }) {
  const t = await getTranslations("app.telas.settings");
  return (
    <section className="oml-card" aria-labelledby="set-install-heading">
      <div className="oml-row oml-sp">
        <h2 id="set-install-heading" className="oml-h2">
          {t("install")}
        </h2>
        <OpenDialog dialog={DIALOG} className="oml-btn2 oml-sm" label={`${t("edit")}: ${t("install")}`}>
          {t("edit")}
        </OpenDialog>
      </div>
      <dl className="set-facts">
        <div>
          <dt>{t("companyName")}</dt>
          <dd>{company || t("noName")}</dd>
        </div>
        <div>
          <dt>{t("publicAddress")}</dt>
          <dd>{address}</dd>
        </div>
        <div>
          <dt>{t("database")}</dt>
          <dd>{sqlite ? t("sqlite") : "Postgres"}</dd>
        </div>
      </dl>
      <SettingsDialog id={DIALOG} title={t("install")}>
        <SettingsForm action={saveSystemAction} button={t("save")}>
          <SettingsField label={t("companyName")} name="company" defaultValue={company} hint={t("companyHint")} />
          <SettingsField label={t("publicAddress")} name="appUrl" type="url" defaultValue={savedAddress} placeholder={address} hint={t("publicHint")} />
        </SettingsForm>
      </SettingsDialog>
    </section>
  );
}
