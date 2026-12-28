"use client";

import { useTranslations } from "next-intl";
import { useState, type ChangeEvent, type FormEvent } from "react";

import type { BrandResult } from "./brand-actions";
import { brandForReport, DEFAULT_COLOR, validColor, type SavedBrand } from "./brand-model";
import { ColorInput } from "./color-input";
import { LogoInput, logoFields, useLogo } from "./logo-input";
import { ReportStage } from "./report-sheet";
import { SaveLine } from "./save-line";
import { Switch } from "./switch";
import { useLogoColors } from "./use-logo-colors";
import { useWork } from "@/ui/state/use-work";

const NEW_BRAND: SavedBrand = { name: "", logoUrl: null, color: DEFAULT_COLOR, site: null, email: null, phone: null, footer: null, hideOpenMap: false };

export function AgencyEditor({ save, initial, accountName, clientName }: { save: (form: FormData) => Promise<BrandResult>; initial: SavedBrand | null; accountName: string | null; clientName: string | null }) {
  const t = useTranslations("app.brand");
  const [brand, setBrand] = useState<SavedBrand>(initial ?? { ...NEW_BRAND, name: accountName ?? "" });
  const [details, setDetails] = useState(false);
  const { logo, pick, remove, stored } = useLogo(initial?.logoUrl ?? null);
  const fromLogo = useLogoColors();
  const [result, setResult] = useState<BrandResult | null>(null);
  const [saving, startSaving] = useWork();

  const change = (part: Partial<SavedBrand>) => {
    setBrand((current) => ({ ...current, ...part }));
    setResult(null);
  };
  const pickLogo = async (file: File) => {
    pick(file);
    setResult(null);
    const [main] = await fromLogo.read(file);
    if (main) setBrand((current) => (current.color === DEFAULT_COLOR ? { ...current, color: main } : current));
  };
  const removeLogo = () => {
    remove();
    fromLogo.forget();
    setResult(null);
  };
  const text = (key: "site" | "email" | "phone" | "footer", name: string = key) => ({ name, value: brand[key] ?? "", onChange: (event: ChangeEvent<HTMLInputElement>) => change({ [key]: event.currentTarget.value || null }) });
  const shown = brandForReport({ ...brand, logoUrl: logo.url, color: validColor(brand.color) ?? DEFAULT_COLOR }, accountName);
  const [logoColor] = fromLogo.colors;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("cor", brand.color);
    logoFields(form, logo);
    startSaving(async () => {
      const answer = await save(form).catch((): BrandResult => ({ ok: false, message: t("failed") }));
      setResult(answer);
      if (answer.ok) stored();
    });
  };

  return (
    <section className="br-studio" aria-labelledby="brand-agency">
      <form onSubmit={submit} onInvalidCapture={() => setDetails(true)} className="br-form" data-brand="form">
        <h2 id="brand-agency" className="oml-h2">{t("agency.title")}</h2>
        <LogoInput logo={logo} name={shown.name} onPick={pickLogo} onRemove={removeLogo} />
        <div className="br-colors">
          <ColorInput label={t("color")} value={brand.color} unset={DEFAULT_COLOR} onChange={(color) => change({ color })} />
          {logoColor && logoColor !== brand.color ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={() => change({ color: logoColor })}>
              {t("useLogoColor")}
            </button>
          ) : null}
        </div>
        <details className="oml-fold oml-fold-line" open={details} onToggle={(event) => setDetails(event.currentTarget.open)}>
          <summary>{t("agency.more")}</summary>
          <div className="br-more">
            <label className="oml-lb">
              {t("agency.name")}
              <input className="oml-in" name="nome" required minLength={2} maxLength={80} value={brand.name} onChange={(event) => change({ name: event.currentTarget.value })} />
            </label>
            <label className="oml-lb">
              {t("agency.site")}
              <input className="oml-in" inputMode="url" maxLength={200} placeholder="youragency.com" {...text("site")} />
            </label>
            <label className="oml-lb">
              {t("agency.email")}
              <input className="oml-in" type="email" maxLength={200} {...text("email")} />
            </label>
            <label className="oml-lb">
              {t("agency.phone")}
              <input className="oml-in" type="tel" maxLength={40} {...text("phone", "telefone")} />
            </label>
            <label className="oml-lb">
              {t("agency.footer")}
              <input className="oml-in" maxLength={200} placeholder={t("agency.footerPlaceholder")} {...text("footer", "rodape")} />
              <span className="oml-hint">{t("agency.footerHint")}</span>
            </label>
            <Switch name="ocultarOpenMap" label={t("agency.hidePowered")} hint={t("agency.hidePoweredHint")} checked={brand.hideOpenMap} onChange={(hideOpenMap) => change({ hideOpenMap })} />
          </div>
        </details>
        <SaveLine saving={saving} result={result} />
      </form>
      <ReportStage brand={{ logoUrl: shown.logoUrl, logoName: shown.name, name: shown.name, color: shown.color, footer: shown.footer, showProduct: shown.showOpenMap }} client={clientName ?? t("preview.client")} />
    </section>
  );
}
