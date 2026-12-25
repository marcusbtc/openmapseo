import { Check, Gauge, Lock, LockOpen, X } from "lucide-react";
import type { ReactNode } from "react";

import type { CheckId, CheckResult, CheckState } from "./analyze";
import { fixId, stateAttr } from "./fixes";
import type { AuditReading } from "./reading";
import { seenOf, type AuditTranslator } from "./words";

export type PreviewProps = { site: string; reading: AuditReading | null; t: AuditTranslator; language: string };

export function previewParts({ reading, t, language }: Omit<PreviewProps, "site">) {
  const checks = new Map(reading?.checks.map((check) => [check.id, check]));
  const points = new Map(reading?.fixes.map((fix) => [fix.check.id, fix.points]));
  const seen = (id: CheckId) => {
    const check = checks.get(id);
    return <span className="site-seen">{check ? seenOf(check, t, language) : t(`short.${id}`)}</span>;
  };
  const gain = (id: CheckId) => (points.has(id) ? <span className="site-gain">{t("points", { n: points.get(id)! })}</span> : null);
  const line = (id: CheckId) => (
    <span className="site-slot-line">
      {seen(id)}
      {gain(id)}
    </span>
  );
  return { empty: checks.size === 0, checks, points, seen, gain, line };
}

export type PreviewParts = ReturnType<typeof previewParts>;

export function Slot({ id, className, parts, children }: { id: CheckId; className: string; parts: PreviewParts; children: ReactNode }) {
  const attributes = { className: `site-slot ${className}`, "data-state": stateAttr(parts.checks.get(id)), "data-slot": id };
  return parts.points.has(id) ? (
    <a {...attributes} href={`#${fixId(id)}`}>
      {children}
    </a>
  ) : (
    <div {...attributes}>{children}</div>
  );
}

export function Fact({ lost, children }: { lost: boolean; children: ReactNode }) {
  return (
    <span className="site-fact" data-missing={lost ? "" : undefined}>
      {children}
    </span>
  );
}

export function Mark({ lost }: { lost: boolean }) {
  const Icon = lost ? X : Check;
  return <Icon className="site-mark" size={13} strokeWidth={2.5} aria-hidden="true" />;
}

const SPEED_SHARE: Record<CheckState, number> = { ok: 100, parcial: 60, falta: 25, sem_dados: 0 };

function speedShare(check: CheckResult | undefined): number {
  const score = check?.values?.score;
  return score === undefined ? SPEED_SHARE[check?.state ?? "sem_dados"] : Number(score);
}

export function SiteWindow({ site, label, parts, children }: { site: string; label: string; parts: PreviewParts; children: ReactNode }) {
  const { empty, checks, seen, gain } = parts;
  const speed = checks.get("speed");
  const LockIcon = checks.get("https")?.detail === "httpsMissing" ? LockOpen : Lock;
  return (
    <div className="site-window" role="group" aria-label={label} data-audit="preview" data-empty={empty ? "" : undefined}>
      <div className="site-bar">
        <span className="site-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <Slot id="https" className="site-address" parts={parts}>
          <LockIcon size={14} strokeWidth={2} aria-hidden="true" />
          <span className="site-domain">{site}</span>
          {seen("https")}
          {gain("https")}
        </Slot>
        <Slot id="speed" className="site-speed" parts={parts}>
          <Gauge size={14} strokeWidth={2} aria-hidden="true" />
          {seen("speed")}
          {gain("speed")}
        </Slot>
      </div>
      <div className="site-load" data-state={stateAttr(speed)} aria-hidden="true">
        <i style={{ width: `${speedShare(speed)}%` }} />
      </div>
      {children}
    </div>
  );
}
