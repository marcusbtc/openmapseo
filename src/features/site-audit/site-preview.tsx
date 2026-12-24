import { Check, Code2, MapPin, Phone, Store, X } from "lucide-react";

import type { CheckResult } from "./analyze";
import { missingFields } from "./fixes";
import { previewParts, SiteWindow, type PreviewProps } from "./site-window";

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
  const { site, checks, t } = preview;
  const parts = previewParts(preview);
  const { checkOf, seen, gain, slot } = parts;
  const empty = checks.length === 0;
  const missing = missingFields(checkOf("nap"));
  const contactKnown = (checkOf("nap")?.state ?? "sem_dados") !== "sem_dados";
  const tiles = tilesOf(checkOf("services"));

  return (
    <SiteWindow site={site} label={t("previewLabel")} empty={empty} parts={parts}>
      <div className="site-body">
        <div className="site-intro">
          <p className="site-name">{business.name}</p>
          <i className="site-line" aria-hidden="true" />
          <i className="site-line" aria-hidden="true" />
          {slot(
            "services",
            "site-services",
            <>
              <span className="site-tiles" aria-hidden="true">
                {tiles.length ? tiles.map((on, n) => <i key={n} data-on={on ? "" : undefined} />) : Array.from({ length: BLANK_TILES }, (_, n) => <i key={n} data-blank="" />)}
              </span>
              <span className="site-slot-line">
                <span className="site-seen">{seen("services")}</span>
                {gain("services")}
              </span>
            </>,
          )}
        </div>
        {slot(
          "map",
          "site-map",
          <>
            <MiniMap />
            <span className="site-slot-line">
              <span className="site-seen">{seen("map")}</span>
              {gain("map")}
            </span>
          </>,
        )}
      </div>
      {slot(
        "nap",
        "site-contact",
        <>
          {empty ? <span className="site-seen">{t("short.nap")}</span> : null}
          {CONTACT.filter(({ field }) => !empty && business[field]).map(({ field, icon: Icon }) => {
            const lost = missing.includes(field);
            const Mark = lost ? X : Check;
            return (
              <span key={field} className="site-fact" data-missing={lost ? "" : undefined}>
                <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                <span className="site-fact-value">{lost ? t(`fieldMissing.${field}`) : business[field]}</span>
                {contactKnown ? <Mark className="site-mark" size={13} strokeWidth={2.5} aria-hidden="true" /> : null}
              </span>
            );
          })}
          {gain("nap")}
        </>,
      )}
      {slot(
        "schema",
        "site-code",
        <>
          <Code2 size={15} strokeWidth={1.9} aria-hidden="true" />
          <span className="site-code-name">{t("short.schema")}</span>
          {empty ? null : <span className="site-seen">{seen("schema")}</span>}
          {gain("schema")}
        </>,
      )}
    </SiteWindow>
  );
}
