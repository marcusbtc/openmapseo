import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { HOSTED_DIALOG } from "@/features/settings/services";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { RemoveButton, SettingsField, SettingsForm } from "@/features/settings/settings-form";
import { HOSTED_SERVICES } from "@/platform/hosted/state";

import { chooseHostedServicesAction, connectHostedKeyAction, disconnectHostedAction } from "./actions";
import { SIGN_IN_PATH } from "./paths";
import type { HostedView } from "./view";

async function KeyForm({ address }: { address: string }) {
  const [t, panel] = await Promise.all([getTranslations("app.hosted.dialog"), getTranslations("app.telas.apiPanel")]);
  return (
    <div className="oml-form">
      <p className="oml-s">{t("keyBody", { permission: panel("scopeInstall") })}</p>
      <div className="oml-row">
        <a className="oml-btn2 oml-sm" href={`${address}/app/connections?tab=api`} target="_blank" rel="noreferrer">
          {t("createKey")} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
        </a>
      </div>
      <SettingsForm action={connectHostedKeyAction} button={t("connectKey")} secondary resetOnSuccess>
        <SettingsField label={t("keyLabel")} name="key" type="password" placeholder="oms_…" autoComplete="off" spellCheck={false} required />
      </SettingsForm>
    </div>
  );
}

async function ConnectAccount({ view }: { view: HostedView }) {
  const t = await getTranslations("app.hosted.dialog");
  if (!view.canReturn) {
    return (
      <>
        <p className="oml-s">{t("noReturn")}</p>
        <KeyForm address={view.address} />
      </>
    );
  }
  return (
    <>
      <p className="oml-s">{t("signInBody")}</p>
      <div className="oml-row">
        <a className="oml-btn" href={SIGN_IN_PATH}>
          {t("signIn")}
        </a>
      </div>
      <details className="oml-fold oml-fold-line">
        <summary>{t("useKey")}</summary>
        <KeyForm address={view.address} />
      </details>
    </>
  );
}

async function ServiceChoice({ view }: { view: HostedView }) {
  const t = await getTranslations("app.hosted");
  return (
    <SettingsForm action={chooseHostedServicesAction} button={t("dialog.save")}>
      <fieldset className="hs-services">
        <legend className="oml-s">{t("dialog.choose")}</legend>
        {HOSTED_SERVICES.map((service) => (
          <label key={service} className="oml-tile oml-choice oml-choice-row">
            <input type="checkbox" name="service" value={service} defaultChecked={view.services.includes(service)} />
            <span className="hs-service">
              <strong>{t(`service.${service}.name`)}</strong>
              <span className="oml-s">{t(`service.${service}.powers`)}</span>
              <span className="oml-s">{t(view.own[service] ? "dialog.own" : "dialog.noKey")}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="oml-s">{t("dialog.spends")}</p>
    </SettingsForm>
  );
}

async function Disconnect({ byKey }: { byKey: boolean }) {
  const t = await getTranslations("app.hosted.dialog");
  return (
    <div className="hs-disconnect">
      {byKey ? <p className="oml-s">{t("revokeKey")}</p> : null}
      <RemoveButton action={disconnectHostedAction} name="openmapseo.com" label={t("disconnect")} confirm={t("disconnectConfirm")} />
    </div>
  );
}

export async function HostedDialog({ view }: { view: HostedView }) {
  const t = await getTranslations("app.hosted");
  return (
    <SettingsDialog id={HOSTED_DIALOG} title={t("title")}>
      {view.link === "on" ? <ServiceChoice view={view} /> : <ConnectAccount view={view} />}
      {view.link === "off" ? null : <Disconnect byKey={view.byKey} />}
    </SettingsDialog>
  );
}
