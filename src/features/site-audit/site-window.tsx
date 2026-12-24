import { Gauge, Lock, LockOpen } from "lucide-react";
import type { ReactNode } from "react";

import type { CheckId, CheckResult } from "./analyze";
import { fixId, stateAttr, type Fix } from "./fixes";
import { seenOf, type AuditTranslator } from "./words";

export type PreviewProps = { site: string; checks: readonly CheckResult[]; fixes: readonly Fix[]; t: AuditTranslator; language: string };

export function previewParts({ checks, fixes, t, language }: Omit<PreviewProps, "site">) {
  const byId = new Map(checks.map((check) => [check.id, check]));
  const points = new Map(fixes.map((fix) => [fix.check.id, fix.points]));
  return {
    checkOf: (id: CheckId) => byId.get(id),
    seen: (id: CheckId) => {
      const check = byId.get(id);
      return check ? seenOf(check, t, language) : t(`short.${id}`);
    },
    gain: (id: CheckId) => (points.has(id) ? <span className="site-gain">{t("points", { n: points.get(id)! })}</span> : null),
    slot: (id: CheckId, className: string, children: ReactNode) => {
      const attributes = { className: `site-slot ${className}`, "data-state": stateAttr(byId.get(id)), "data-slot": id };
      return points.has(id) ? (
        <a {...attributes} href={`#${fixId(id)}`}>
          {children}
        </a>
      ) : (
        <div {...attributes}>{children}</div>
      );
    },
  };
}

export type PreviewParts = ReturnType<typeof previewParts>;

function speedShare(check: CheckResult | undefined): number {
  if (check?.values?.score !== undefined) return Number(check.values.score);
  return check?.state === "ok" ? 100 : check?.state === "parcial" ? 60 : check?.state === "falta" ? 25 : 0;
}

export function SiteWindow({ site, label, empty, parts, children }: { site: string; label: string; empty: boolean; parts: PreviewParts; children: ReactNode }) {
  const { checkOf, seen, gain, slot } = parts;
  const LockIcon = checkOf("https")?.detail === "httpsMissing" ? LockOpen : Lock;
  return (
    <div className="site-window" role="group" aria-label={label} data-audit="preview" data-empty={empty ? "" : undefined}>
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
      <div className="site-load" data-state={stateAttr(checkOf("speed"))} aria-hidden="true">
        <i style={{ width: `${speedShare(checkOf("speed"))}%` }} />
      </div>
      {children}
    </div>
  );
}
