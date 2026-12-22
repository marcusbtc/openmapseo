"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useState } from "react";
import { useFormStatus } from "react-dom";

import type { BrandResult } from "@/features/agency/brand-actions";
import { brandForReport, type SavedBrand } from "@/features/agency/brand-model";

function Send() {
  const { pending } = useFormStatus();
  const t = useTranslations("app.marca");
  return (
    <button type="submit" className="oml-btn" disabled={pending}>
      {pending ? t("saving") : t("save")}
    </button>
  );
}

export function BrandForm({ acao, initial, accountName }: { acao: (p: BrandResult, f: FormData) => Promise<BrandResult>; initial: SavedBrand | null; accountName: string | null }) {
  const t = useTranslations("app.marca");
  const colorLabelId = useId();
  const hexInputId = useId();
  const colorHintId = useId();
  const [r, send] = useActionState(acao, null);
  const [m, setM] = useState<SavedBrand>(
    initial ?? { nome: accountName ?? "", logoUrl: null, cor: "#1F6FEB", site: null, email: null, telefone: null, rodape: null, ocultarOpenMap: false },
  );
  const [logoLocal, setLogoLocal] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  useEffect(() => () => {
    if (logoLocal) URL.revokeObjectURL(logoLocal);
  }, [logoLocal]);
  const change = (field: keyof SavedBrand) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.currentTarget.type === "checkbox" ? e.currentTarget.checked : e.currentTarget.value || null;
    setM((current) => ({ ...current, [field]: value }));
  };
  const logo = remove ? null : (logoLocal ?? m.logoUrl);
  const preview = brandForReport({ ...m, nome: m.nome || accountName || "", logoUrl: logo, cor: /^#[0-9a-f]{6}$/i.test(m.cor) ? m.cor : "#1F6FEB" }, accountName);

  return (
    <div className="ma-grid">
      <form action={send} className="oml-col ma-form" data-brand="form">
        <label className="oml-lb">
          {t("name")}
          <input className="oml-in" name="nome" required minLength={2} maxLength={80} defaultValue={m.nome} onChange={change("nome")} />
          <span className="oml-hint">{t("nameHint")}</span>
        </label>
        <div className="oml-col ma-logo">
          <label className="oml-lb">
            {t("logo")}
            <input
              className="oml-in"
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                setRemove(false);
                setLogoLocal(f ? URL.createObjectURL(f) : null);
              }}
            />
            <span className="oml-hint">{t("logoHint")}</span>
          </label>
          {m.logoUrl ? (
            <label className="ma-check">
              <input type="checkbox" name="tirarLogo" checked={remove} onChange={(e) => setRemove(e.currentTarget.checked)} />
              {t("removeLogo")}
            </label>
          ) : null}
        </div>
        <div className="oml-lb" role="group" aria-labelledby={colorLabelId}>
          <label id={colorLabelId} htmlFor={hexInputId}>
            {t("color")}
          </label>
          <span className="oml-row ma-color">
            <input type="color" className="oml-in ma-color-input" aria-label={t("color")} value={/^#[0-9a-f]{6}$/i.test(m.cor) ? m.cor : "#1F6FEB"} onChange={(e) => {
                const color = e.currentTarget.value.toUpperCase();
                setM((a) => ({ ...a, cor: color }));
              }} />
            <input id={hexInputId} className="oml-in ma-color-input" name="cor" aria-label={`${t("color")} (#RRGGBB)`} aria-describedby={preview.colorOnWhite.toUpperCase() !== preview.cor.toUpperCase() ? colorHintId : undefined} value={m.cor} pattern="#[0-9A-Fa-f]{6}" maxLength={7} onChange={(e) => {
                const color = e.currentTarget.value;
                setM((a) => ({ ...a, cor: color }));
              }} />
          </span>
          {preview.colorOnWhite.toUpperCase() !== preview.cor.toUpperCase() ? <span id={colorHintId} className="oml-hint">{t("colorAdjusted", { color: preview.colorOnWhite })}</span> : null}
        </div>
        <details className="oml-fold oml-fold-line" open={Boolean(initial?.site || initial?.email || initial?.telefone || initial?.rodape) || undefined}>
          <summary>{t("more")}</summary>
          <div className="oml-g2 ma-contact">
            <label className="oml-lb">
              {t("site")}
              <input className="oml-in" name="site" inputMode="url" maxLength={200} defaultValue={m.site ?? ""} onChange={change("site")} placeholder="youragency.com" />
            </label>
            <label className="oml-lb">
              {t("email")}
              <input className="oml-in" name="email" type="email" maxLength={200} defaultValue={m.email ?? ""} onChange={change("email")} />
            </label>
            <label className="oml-lb">
              {t("phone")}
              <input className="oml-in" name="telefone" maxLength={40} defaultValue={m.telefone ?? ""} onChange={change("telefone")} />
            </label>
          </div>
          <label className="oml-lb">
            {t("footer")}
            <input className="oml-in" name="rodape" maxLength={200} defaultValue={m.rodape ?? ""} onChange={change("rodape")} placeholder={t("footerPlaceholder")} />
            <span className="oml-hint">{t("footerHint")}</span>
          </label>
        </details>
        <label className="ma-check ma-hide" data-brand="hide-product">
          <input type="checkbox" name="ocultarOpenMap" checked={m.ocultarOpenMap} onChange={change("ocultarOpenMap")} />
          <span>
            {t("hidePowered")}
            <span className="oml-hint">{t("hidePoweredHint")}</span>
          </span>
        </label>
        <div className="oml-row">
          <Send />
          {r ? (
            <p role={r.ok ? "status" : "alert"} className={`oml-s ${r.ok ? "oml-ok" : "oml-bad"}`}>
              {r.mensagem}
            </p>
          ) : null}
        </div>
      </form>

      <figure className="ma-preview" aria-label={t("previewLabel")} data-brand="preview">
        <figcaption className="oml-s">{t("previewLabel")}</figcaption>
        <div className="ma-sheet">
          <div className="ma-band" style={{ background: preview.cor, color: preview.textOnColor }}>
            {preview.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- prévia de upload local (blob:) e do /api/uploads
              <img src={preview.logoUrl} alt={t("logoAlt", { name: preview.nome })} className="ma-logo-img" />
            ) : (
              <span className="ma-name">{preview.nome}</span>
            )}
            <span className="ma-month">{t("previewMonth")}</span>
          </div>
          <div className="ma-body">
            <p className="ma-title" style={{ color: preview.colorOnWhite }}>
              {t("previewTitle")}
            </p>
            <div className="ma-bars" aria-hidden="true">
              {[72, 54, 88, 40].map((w, i) => (
                <span key={i} style={{ width: `${w}%`, background: preview.colorOnWhite, opacity: 1 - i * 0.18 }} />
              ))}
            </div>
          </div>
          <div className="ma-foot">
            <span>{preview.rodape}</span>
            {preview.showOpenMap ? <span data-brand="powered">{t("poweredBy")}</span> : null}
          </div>
        </div>
      </figure>
    </div>
  );
}
