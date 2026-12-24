import { Check, Code2, Gauge, Lock, LockOpen, MapPin, Phone, Store, X } from "lucide-react";
import type { ReactNode } from "react";

import type { CheckId, CheckResult } from "./analyze";
import { fixId, missingFields, stateAttr, type Fix } from "./fixes";
import { seenOf, type AuditTranslator } from "./words";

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

function speedShare(check: CheckResult | undefined): number {
  if (check?.values?.score !== undefined) return Number(check.values.score);
  return check?.state === "ok" ? 100 : check?.state === "parcial" ? 60 : check?.state === "falta" ? 25 : 0;
}

export function SitePreview({ site, business, checks, fixes, t, language }: { site: string; business: PreviewBusiness; checks: readonly CheckResult[]; fixes: readonly Fix[]; t: AuditTranslator; language: string }) {
  const byId = new Map(checks.map((check) => [check.id, check]));
  const points = new Map(fixes.map((fix) => [fix.check.id, fix.points]));
  const empty = checks.length === 0;
  const missing = missingFields(byId.get("nap"));
  const contactKnown = (byId.get("nap")?.state ?? "sem_dados") !== "sem_dados";
  const tiles = tilesOf(byId.get("services"));
  const seen = (id: CheckId) => {
    const check = byId.get(id);
    return check ? seenOf(check, t, language) : t(`short.${id}`);
  };
  const gain = (id: CheckId) => (points.has(id) ? <span className="site-gain">{t("points", { n: points.get(id)! })}</span> : null);
  const slot = (id: CheckId, className: string, children: ReactNode) => {
    const attributes = { className: `site-slot ${className}`, "data-state": stateAttr(byId.get(id)), "data-slot": id };
    return points.has(id) ? (
      <a {...attributes} href={`#${fixId(id)}`}>
        {children}
      </a>
    ) : (
      <div {...attributes}>{children}</div>
    );
  };
  const LockIcon = byId.get("https")?.detail === "httpsMissing" ? LockOpen : Lock;

  return (
    <div className="site-window" role="group" aria-label={t("previewLabel")} data-audit="preview" data-empty={empty ? "" : undefined}>
      <div className="site-bar">
        <span className="site-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {slot(
          "https",
          "site-address",
          <>
            <LockIcon size={14} strokeWidth={2} aria-hidden="true" />
            <span className="site-domain">{site}</span>
            <span className="site-seen">{seen("https")}</span>
            {gain("https")}
          </>,
        )}
        {slot(
          "speed",
          "site-speed",
          <>
            <Gauge size={14} strokeWidth={2} aria-hidden="true" />
            <span className="site-seen">{seen("speed")}</span>
            {gain("speed")}
          </>,
        )}
      </div>
      <div className="site-load" data-state={stateAttr(byId.get("speed"))} aria-hidden="true">
        <i style={{ width: `${speedShare(byId.get("speed"))}%` }} />
      </div>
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
    </div>
  );
}
