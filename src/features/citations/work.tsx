import { ArrowUpRight, CircleAlert, CircleCheck, CircleHelp } from "lucide-react";

import type { CheckOutcome } from "@/features/citations/check";
import type { CitationTexts } from "@/features/citations/hero";
import { Monogram } from "@/features/citations/monogram";
import { fixesOf, type Fix, type LaneItem } from "@/features/citations/standing";
import Link from "@/ui/app/link";

const FIXES_SHOWN = 5;
const NEXT_SHOWN = 4;

function FixRow({ fix, phone, t }: { fix: Fix; phone: string; t: CitationTexts }) {
  const { citation, lane, reasons } = fix;
  const Icon = lane === "different" ? CircleAlert : CircleHelp;
  return (
    <li className="cit-fix" data-lane={lane}>
      <span className="cit-fix-icon">
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="cit-fix-text">
        <h3 className="oml-h3">{citation.directoryName}</h3>
        <p className="oml-p">{reasons.map((reason) => t(`reasons.${reason}`, { theirs: citation.otherPhone ?? "", ours: phone })).join(" ")}</p>
      </div>
      <a className="oml-btn2 oml-sm cit-fix-open" href={citation.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("openListingOf", { name: citation.directoryName })}>
        {t("openListing")}
        <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
      </a>
    </li>
  );
}

export function FixList({ result, t }: { result: CheckOutcome; t: CitationTexts }) {
  const fixes = fixesOf(result);
  const rows = fixes.map((fix) => <FixRow key={fix.citation.directory} fix={fix} phone={result.nap.phone ?? ""} t={t} />);
  return (
    <section className="oml-card" aria-labelledby="cit-fixes">
      <h2 className="oml-h2" id="cit-fixes">
        {t("fixTitle")}
      </h2>
      {fixes.length ? (
        <>
          <ul className="cit-fixes">{rows.slice(0, FIXES_SHOWN)}</ul>
          {fixes.length > FIXES_SHOWN ? (
            <details className="oml-fold oml-fold-line">
              <summary>{t("fixMore", { n: fixes.length - FIXES_SHOWN })}</summary>
              <ul className="cit-fixes">{rows.slice(FIXES_SHOWN)}</ul>
            </details>
          ) : null}
        </>
      ) : (
        <p className="cit-clear">
          <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
          {result.citations.length ? t("fixNone") : t("listingsEmpty")}
        </p>
      )}
    </section>
  );
}

export function NextDirectories({ missing, submitted, t }: { missing: LaneItem[]; submitted: number; t: CitationTexts }) {
  if (!missing.length && !submitted) return null;
  return (
    <section className="oml-card" aria-labelledby="cit-next">
      <h2 className="oml-h2" id="cit-next">
        {t("nextTitle")}
      </h2>
      {missing.length ? (
        <ul className="cit-next">
          {missing.slice(0, NEXT_SHOWN).map((item) => (
            <li key={item.id}>
              <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("openSignup", { name: item.name })}>
                <Monogram name={item.name} />
                <span>{item.name}</span>
                <ArrowUpRight size={16} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {submitted ? <p className="oml-s">{t("nextSubmitted", { n: submitted })}</p> : null}
      <Link href="/app/citations/build" className="oml-btn2 oml-sm cit-next-all">
        {t("nextAll")}
      </Link>
    </section>
  );
}

export function CheckHistory({ checks, t, format }: { checks: Array<{ feitaEm: Date; result: CheckOutcome }>; t: CitationTexts; format: (date: Date) => string }) {
  if (checks.length <= 1) return null;
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("historyTitle")}</summary>
      <ul className="cit-history">
        {checks.map(({ feitaEm, result }) => (
          <li key={feitaEm.toISOString()} className="oml-li oml-sp">
            <span>{format(feitaEm)}</span>
            <span className="oml-s">{t("historyLine", { found: result.citations.length, total: result.totalDirectories, consistency: result.consistency ?? 0 })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
