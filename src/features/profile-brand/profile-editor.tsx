"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";

import { brandForReport, validColor, type SavedBrand } from "@/features/agency/brand-model";
import { ColorInput } from "@/features/agency/color-input";
import { LogoInput, logoFields, useLogo } from "@/features/agency/logo-input";
import { ReportSheet } from "@/features/agency/report-sheet";
import { useLogoColors } from "@/features/agency/use-logo-colors";
import { contrast } from "@/ui/accessible-color";

import type { ProfileBrandResult } from "./actions";
import type { ProfileBrand } from "./model";

const BLANK = "#DDE2E0";

function BrandBoard({ logoUrl, name, color, accent }: { logoUrl: string | null; name: string; color: string | null; accent: string | null }) {
  const t = useTranslations("app.brand.profile");
  const onColor = color && contrast(color, "#FEFFFA") >= contrast(color, "#092742") ? "#FEFFFA" : "#092742";
  return (
    <div className="br-board" role="img" aria-label={t("board", { name })}>
      <span className="br-board-tile" data-surface="light">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview or stored upload
          <img src={logoUrl} alt="" />
        ) : (
          <strong>{name}</strong>
        )}
      </span>
      <span className="br-board-tile" style={{ background: color ?? BLANK, color: onColor }}>
        <strong>{name}</strong>
      </span>
      <span className="br-board-colors">
        <i style={{ background: color ?? BLANK }} />
        <i style={{ background: accent ?? BLANK }} />
      </span>
    </div>
  );
}

export function ProfileEditor({ save, initial, agency, accountName, clientName }: { save: (form: FormData) => Promise<ProfileBrandResult>; initial: ProfileBrand; agency: SavedBrand | null; accountName: string | null; clientName: string }) {
  const t = useTranslations("app.brand");
  const [color, setColor] = useState(initial.color ?? "");
  const [accent, setAccent] = useState(initial.accent ?? "");
  const [onReports, setOnReports] = useState(initial.onReports);
  const { logo, pick, remove, stored } = useLogo(initial.logoUrl);
  const [result, setResult] = useState<ProfileBrandResult | null>(null);
  const [saving, startSaving] = useTransition();
  const found = useLogoColors(logo.url);
  const edited = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setResult(null);
  };

  const ours = brandForReport(agency, accountName);
  const chosen = validColor(color);
  const sheet = {
    logoUrl: (onReports && logo.url) || ours.logoUrl,
    logoName: onReports && logo.url ? clientName : ours.nome,
    name: ours.nome,
    color: (onReports && chosen) || ours.cor,
    footer: ours.rodape,
    showProduct: ours.showOpenMap,
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData();
    form.set("color", color);
    form.set("accent", accent);
    form.set("onReports", onReports ? "on" : "off");
    logoFields(form, logo);
    startSaving(async () => {
      const answer = await save(form).catch((): ProfileBrandResult => ({ ok: false, message: t("failed") }));
      setResult(answer);
      if (answer.ok) stored();
    });
  };

  return (
    <section className="br-studio" aria-labelledby="brand-client">
      <form onSubmit={submit} className="br-form" data-brand="profile-form">
        <h2 id="brand-client" className="oml-h2">{t("profile.identity")}</h2>
        <LogoInput logo={logo} name={clientName} onPick={edited(pick)} onRemove={() => edited(remove)(undefined)} />
        <ColorInput label={t("color")} value={color} unset={BLANK} suggestions={found} onChange={edited(setColor)} />
        <ColorInput label={t("profile.accent")} value={accent} unset={BLANK} suggestions={found} onChange={edited(setAccent)} />
        <fieldset className="br-choice">
          <legend>{t("profile.onReports")}</legend>
          {[false, true].map((client) => (
            <label key={String(client)}>
              <input type="radio" name="onReports" checked={onReports === client} onChange={() => edited(setOnReports)(client)} />
              <span>
                {t(client ? "profile.useClient" : "profile.useAgency")}
                <span className="oml-hint">{t(client ? "profile.useClientHint" : "profile.useAgencyHint")}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="br-save">
          <button type="submit" className="oml-btn" disabled={saving} aria-busy={saving}>
            {saving ? t("saving") : t("save")}
          </button>
          {result ? (
            <p role={result.ok ? "status" : "alert"} className={result.ok ? "oml-s oml-ok" : "oml-s oml-bad"}>
              {result.message}
            </p>
          ) : null}
        </div>
      </form>
      <div className="br-stage">
        <BrandBoard logoUrl={logo.url} name={clientName} color={chosen} accent={validColor(accent)} />
        <p className="br-stage-title">{t("preview.label")}</p>
        <ReportSheet brand={sheet} client={clientName} />
        <p className="br-stage-caption">{t("preview.sample")}</p>
      </div>
    </section>
  );
}
