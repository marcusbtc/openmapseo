"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";

import { brandForReport, validColor, type SavedBrand } from "@/features/agency/brand-model";
import { ColorInput } from "@/features/agency/color-input";
import { LogoInput, logoFields, useLogo } from "@/features/agency/logo-input";
import { ReportStage } from "@/features/agency/report-sheet";
import { SaveLine } from "@/features/agency/save-line";
import { Switch } from "@/features/agency/switch";
import { useLogoColors } from "@/features/agency/use-logo-colors";
import { useWork } from "@/ui/state/use-work";

import type { ProfileBrandResult } from "./actions";
import { ReferencePhotos, type PhotoActions } from "./reference-photos";
import { IMAGE_STYLE_MAX, type ProfileBrand } from "./model";

const BLANK = "#DDE2E0";

type Props = { save: (form: FormData) => Promise<ProfileBrandResult>; photos: PhotoActions; initial: ProfileBrand; agency: SavedBrand | null; accountName: string | null; clientName: string };

export function ProfileEditor({ save, photos, initial, agency, accountName, clientName }: Props) {
  const t = useTranslations("app.brand");
  const [color, setColor] = useState(initial.color ?? "");
  const [accent, setAccent] = useState(initial.accent ?? "");
  const [onReports, setOnReports] = useState(initial.onReports);
  const [style, setStyle] = useState(initial.imageStyle ?? "");
  const { logo, pick, remove, stored } = useLogo(initial.logoUrl);
  const fromLogo = useLogoColors();
  const [result, setResult] = useState<ProfileBrandResult | null>(null);
  const [saving, startSaving] = useWork();
  const edited = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setResult(null);
  };
  const pickLogo = async (file: File) => {
    edited(pick)(file);
    const [main, second] = await fromLogo.read(file);
    if (main) setColor((current) => current || main);
    if (second) setAccent((current) => current || second);
  };
  const removeLogo = () => {
    remove();
    fromLogo.forget();
    setResult(null);
  };

  const [logoColor, logoAccent] = fromLogo.colors;
  const differs = Boolean((logoColor && logoColor !== color) || (logoAccent && logoAccent !== accent));
  const takeLogoColors = () => {
    if (logoColor) setColor(logoColor);
    if (logoAccent) setAccent(logoAccent);
    setResult(null);
  };

  const ours = brandForReport(agency, accountName);
  const sheet = {
    logoUrl: (onReports && logo.url) || ours.logoUrl,
    logoName: onReports && logo.url ? clientName : ours.name,
    name: ours.name,
    color: (onReports && validColor(color)) || ours.color,
    footer: ours.footer,
    showProduct: ours.showOpenMap,
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData();
    form.set("color", color);
    form.set("accent", accent);
    form.set("onReports", onReports ? "on" : "off");
    form.set("imageStyle", style);
    logoFields(form, logo);
    startSaving(async () => {
      const answer = await save(form).catch((): ProfileBrandResult => ({ ok: false, message: t("failed") }));
      setResult(answer);
      if (answer.ok) stored();
    });
  };

  return (
    <section className="br-studio" aria-label={t("profile.title")}>
      <form onSubmit={submit} className="br-form" data-brand="profile-form">
        <LogoInput logo={logo} name={clientName} onPick={pickLogo} onRemove={removeLogo} />
        <div className="br-colors">
          <ColorInput label={t("color")} value={color} unset={BLANK} onChange={edited(setColor)} />
          <ColorInput label={t("profile.accent")} value={accent} unset={BLANK} onChange={edited(setAccent)} />
          {differs ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={takeLogoColors}>
              {t("useLogoColor")}
            </button>
          ) : null}
        </div>
        <Switch name="onReports" label={t("profile.onReports")} hint={onReports === initial.onReports ? undefined : t("profile.nextReports")} checked={onReports} onChange={edited(setOnReports)} />
        <details className="oml-fold oml-fold-line">
          <summary>{t("profile.images")}</summary>
          <div className="br-more">
            <label className="oml-lb">
              {t("profile.style")}
              <textarea className="oml-in" rows={2} maxLength={IMAGE_STYLE_MAX} value={style} placeholder={t("profile.stylePlaceholder")} onChange={(event) => edited(setStyle)(event.currentTarget.value)} />
            </label>
            <ReferencePhotos {...photos} initial={initial.references} />
          </div>
        </details>
        <SaveLine saving={saving} result={result} />
      </form>
      <ReportStage brand={sheet} client={clientName} />
    </section>
  );
}
