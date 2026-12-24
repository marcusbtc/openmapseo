"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type ChangeEvent, type FormEvent } from "react";

import type { BrandResult } from "./brand-actions";
import { brandForReport, DEFAULT_COLOR, validColor, type SavedBrand } from "./brand-model";
import { ColorInput } from "./color-input";
import { LogoInput, logoFields, useLogo } from "./logo-input";
import { ReportSheet } from "./report-sheet";
import { useLogoColors } from "./use-logo-colors";

const NEW_BRAND: SavedBrand = { nome: "", logoUrl: null, cor: DEFAULT_COLOR, site: null, email: null, telefone: null, rodape: null, ocultarOpenMap: false };

export function AgencyEditor({ save, initial, accountName, clientName }: { save: (form: FormData) => Promise<BrandResult>; initial: SavedBrand | null; accountName: string | null; clientName: string | null }) {
  const t = useTranslations("app.brand");
  const [brand, setBrand] = useState<SavedBrand>(initial ?? { ...NEW_BRAND, nome: accountName ?? "" });
  const { logo, pick, remove, stored } = useLogo(initial?.logoUrl ?? null);
  const [result, setResult] = useState<BrandResult | null>(null);
  const [saving, startSaving] = useTransition();
  const found = useLogoColors(logo.url);

  const change = (part: Partial<SavedBrand>) => {
    setBrand((current) => ({ ...current, ...part }));
    setResult(null);
  };
  const text = (key: "site" | "email" | "telefone" | "rodape") => ({ name: key, value: brand[key] ?? "", onChange: (event: ChangeEvent<HTMLInputElement>) => change({ [key]: event.currentTarget.value || null }) });
  const shown = brandForReport({ ...brand, logoUrl: logo.url, cor: validColor(brand.cor) ?? DEFAULT_COLOR }, accountName);
  const adjusted = shown.colorOnWhite.toUpperCase() !== shown.cor.toUpperCase();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("cor", brand.cor);
    logoFields(form, logo);
    startSaving(async () => {
      const answer = await save(form).catch((): BrandResult => ({ ok: false, message: t("failed") }));
      setResult(answer);
      if (answer.ok) stored();
    });
  };

  return (
    <section className="br-studio" aria-labelledby="brand-agency">
      <form onSubmit={submit} className="br-form" data-brand="form">
        <div>
          <h2 id="brand-agency" className="oml-h2">{t("agency.title")}</h2>
          <p className="oml-s">{t("agency.text")}</p>
        </div>
        <LogoInput logo={logo} name={shown.nome} onPick={(file) => { pick(file); setResult(null); }} onRemove={() => { remove(); setResult(null); }} />
        <label className="oml-lb">
          {t("agency.name")}
          <input className="oml-in" name="nome" required minLength={2} maxLength={80} value={brand.nome} onChange={(event) => change({ nome: event.currentTarget.value })} />
        </label>
        <ColorInput label={t("color")} value={brand.cor} unset={DEFAULT_COLOR} suggestions={found} hint={adjusted ? t("agency.colorAdjusted", { color: shown.colorOnWhite }) : null} onChange={(cor) => change({ cor })} />
        <details className="oml-fold oml-fold-line">
          <summary>{t("agency.more")}</summary>
          <div className="br-more">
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
              <input className="oml-in" type="tel" maxLength={40} {...text("telefone")} />
            </label>
            <label className="oml-lb">
              {t("agency.footer")}
              <input className="oml-in" maxLength={200} placeholder={t("agency.footerPlaceholder")} {...text("rodape")} />
              <span className="oml-hint">{t("agency.footerHint")}</span>
            </label>
          </div>
        </details>
        <label className="br-check" data-brand="hide-product">
          <input type="checkbox" name="ocultarOpenMap" checked={brand.ocultarOpenMap} onChange={(event) => change({ ocultarOpenMap: event.currentTarget.checked })} />
          <span>
            {t("agency.hidePowered")}
            <span className="oml-hint">{t("agency.hidePoweredHint")}</span>
          </span>
        </label>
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
        <p className="br-stage-title">{t("preview.label")}</p>
        <ReportSheet brand={{ logoUrl: shown.logoUrl, logoName: shown.nome, name: shown.nome, color: shown.cor, footer: shown.rodape, showProduct: shown.showOpenMap }} client={clientName ?? t("preview.client")} />
        <p className="br-stage-caption">{t("preview.sample")}</p>
      </div>
    </section>
  );
}
