import { Code2, MapPin, Phone, Store } from "lucide-react";

import type { CheckResult } from "./analyze";
import { missingFields } from "./fixes";
import { Fact, Mark, previewParts, SiteWindow, Slot, type PreviewProps } from "./site-window";

export type PreviewBusiness = { name: string; address: string | null; phone: string | null };

const TILES_SHOWN = 6;
const BLANK_TILES = 3;
const CONTACT = [
  { field: "name", icon: Store },
  { field: "address", icon: MapPin },
  { field: "phone", icon: Phone },
] as const;

function MiniMap() {
  return (
    <svg className="site-map-art" viewBox="0 0 200 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="site-map-park" d="M0 0h62v40H0z M138 70h62v40h-62z" />
      <path className="site-map-river" d="M0 92c40-18 62 6 96-10s58-52 104-44" />
      <path className="site-map-street" d="M70-4v118 M130-4v118 M-4 48h208 M-4 80h208 M0 12l200 52" />
      <path className="site-map-pin" d="M100 66c-10-12-15-19-15-26a15 15 0 0 1 30 0c0 7-5 14-15 26z" />
      <circle className="site-map-dot" cx="100" cy="40" r="5.5" />
    </svg>
  );
}

function tilesOf(check: CheckResult | undefined): boolean[] {
  const found = Number(check?.values?.found ?? 0);
  const total = Number(check?.values?.total ?? 0);
  if (!total) return [];
  const shown = Math.min(TILES_SHOWN, total);
  const filled = found === total ? shown : Math.min(shown - 1, Math.round((found / total) * shown));
  return Array.from({ length: shown }, (_, n) => n < filled);
}

export function SitePreview({ business, ...preview }: PreviewProps & { business: PreviewBusiness }) {
  const { site, t } = preview;
  const parts = previewParts(preview);
  const { empty, checks, seen, gain, line } = parts;
  const contact = checks.get("nap");
  const missing = missingFields(contact);
  const contactKnown = (contact?.state ?? "sem_dados") !== "sem_dados";
  const tiles = tilesOf(checks.get("services"));

  return (
    <SiteWindow site={site} label={t("previewLabel")} parts={parts}>
      <div className="site-body">
        <div className="site-intro">
          <p className="site-name">{business.name}</p>
          <i className="site-line" aria-hidden="true" />
          <i className="site-line" aria-hidden="true" />
          <Slot id="services" className="site-services" parts={parts}>
            <span className="site-tiles" aria-hidden="true">
              {tiles.length ? tiles.map((on, n) => <i key={n} data-on={on ? "" : undefined} />) : Array.from({ length: BLANK_TILES }, (_, n) => <i key={n} data-blank="" />)}
            </span>
            {line("services")}
          </Slot>
        </div>
        <Slot id="map" className="site-map" parts={parts}>
          <MiniMap />
          {line("map")}
        </Slot>
      </div>
      <Slot id="nap" className="site-contact" parts={parts}>
        {empty
          ? seen("nap")
          : CONTACT.filter(({ field }) => business[field]).map(({ field, icon: Icon }) => (
              <Fact key={field} lost={missing.includes(field)}>
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                <span className="site-fact-value">{missing.includes(field) ? t(`fieldMissing.${field}`) : business[field]}</span>
                {contactKnown ? <Mark lost={missing.includes(field)} /> : null}
              </Fact>
            ))}
        {gain("nap")}
      </Slot>
      <Slot id="schema" className="site-code" parts={parts}>
        <Code2 size={15} strokeWidth={1.9} aria-hidden="true" />
        <span className="site-code-name">{t("short.schema")}</span>
        {empty ? null : seen("schema")}
        {gain("schema")}
      </Slot>
    </SiteWindow>
  );
}
