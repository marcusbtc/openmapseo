import { ChevronsRight, Code2, Gauge, LayoutGrid, Lock, MapPin, PenLine, Store, Tag, Truck, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { More, StateIcon } from "@/ui/state/state-view";

import { VIEW_CHECKS, type AuditView, type CheckId } from "./analyze";
import { CHECK_STATE_ATTR, fixId, visualState } from "./fixes";
import type { AuditReading } from "./reading";
import { detailOf, fixTitleOf, type AuditTranslator } from "./words";

const ICON: Record<CheckId, LucideIcon> = { nap: Store, schema: Code2, map: MapPin, services: LayoutGrid, speed: Gauge, https: Lock, product: Tag, policies: Truck, copy: PenLine, breadcrumb: ChevronsRight };

export function AuditFixes({ view, reading, copy, t, ts, language }: { view: AuditView; reading: AuditReading; copy: ReactNode; t: AuditTranslator; ts: Translate; language: string }) {
  const { checks, fixes } = reading;
  const closed = VIEW_CHECKS[view].flatMap((id) => checks.filter((check) => check.id === id && (check.state === "ok" || check.state === "sem_dados")));
  return (
    <section className="oml-card" aria-labelledby="site-fixes-title" data-audit="fixes">
      <div className="oml-row oml-sp site-card-head">
        <h2 className="oml-h2" id="site-fixes-title">
          {fixes.length ? t("fixTitle") : t("fixNone")}
        </h2>
        {copy}
      </div>
      {fixes.length ? (
        <ol className="site-fixes">
          {fixes.map(({ check, points }) => {
            const Icon = ICON[check.id];
            return (
              <li key={check.id} id={fixId(check.id)} className="site-fix" data-state={CHECK_STATE_ATTR[check.state]}>
                <span className="site-fix-icon">
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="site-fix-text">
                  <strong>{fixTitleOf(check, t, language)}</strong>
                  <span>{detailOf(check, t, language)}</span>
                </span>
                <span className="site-gain">{t("points", { n: points })}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {closed.length ? (
        <More summary={closed.some((check) => check.state === "sem_dados") ? ts("showDoneUnknown", { n: closed.length }) : ts("showDone", { n: closed.length })}>
          <ul className="site-closed">
            {closed.map((check) => (
              <li key={check.id} data-state={CHECK_STATE_ATTR[check.state]}>
                <StateIcon state={visualState(check)} size={14} />
                <span>{detailOf(check, t, language)}</span>
              </li>
            ))}
          </ul>
        </More>
      ) : null}
    </section>
  );
}
