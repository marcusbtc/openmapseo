"use client";

import { useFormatter, useTranslations } from "next-intl";

const PINS = ["middle", "top", "middle", "low", "top", "top", "top", "middle", "middle", "top", "low", "middle"] as const;

export type SheetBrand = { logoUrl: string | null; logoName: string; name: string; color: string; footer: string; showProduct: boolean };

export function ReportStage({ brand, client }: { brand: SheetBrand; client: string }) {
  const t = useTranslations("app.brand.preview");
  const format = useFormatter();
  return (
    <div className="br-stage" style={{ background: `color-mix(in srgb, ${brand.color} 16%, var(--color-ghost))` }}>
      <figure className="br-sheet" aria-label={t("label")} data-brand="preview">
        <div className="br-sheet-line" style={{ background: brand.color }} />
        <div className="br-sheet-head">
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview or stored upload
            <img src={brand.logoUrl} alt={t("logoAlt", { name: brand.logoName })} />
          ) : (
            <strong>{brand.name}</strong>
          )}
          <span>{t("month")}</span>
        </div>
        <div className="br-sheet-body">
          <p className="br-sheet-client">{client}</p>
          <div className="br-sheet-map">
            <div>
              <strong>{format.number(0.42, { style: "percent" })}</strong>
              <span>{t("map")}</span>
            </div>
            <div className="br-sheet-pins" aria-hidden="true">
              {PINS.map((band, i) => (
                <i key={i} data-band={band} />
              ))}
            </div>
          </div>
        </div>
        <figcaption className="br-sheet-foot">
          <span>{brand.footer}</span>
          {brand.showProduct ? <span data-brand="powered">{t("poweredBy")}</span> : null}
        </figcaption>
      </figure>
      <p className="br-stage-caption">{t("sample")}</p>
    </div>
  );
}
