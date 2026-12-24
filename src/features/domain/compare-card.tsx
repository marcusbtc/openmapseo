import type { ReactNode } from "react";

import Link from "@/ui/app/link";

import type { AnalysisView } from "./store";
import type { DomainTexts } from "./texts";

export function CompareCard({ sites, own, current, number, t, children }: { sites: readonly AnalysisView[]; own: string | null; current: string; number: Intl.NumberFormat; t: DomainTexts; children: ReactNode }) {
  const ranked = [...sites].sort((a, b) => (b.backlinks?.authority ?? -1) - (a.backlinks?.authority ?? -1));
  return (
    <section className="oml-card" aria-labelledby="dom-compare">
      <div className="dom-title">
        <h2 id="dom-compare" className="oml-h2">
          {t("compareTitle")}
        </h2>
        <p className="oml-s">{t("compareLede")}</p>
      </div>
      <ul className="dom-compare">
        {ranked.map(({ dominio, backlinks }) => (
          <li key={dominio} data-own={dominio === own ? "" : undefined}>
            <span className="dom-compare-name">
              <Link className="dom-link" href={`/app/domain?d=${encodeURIComponent(dominio)}`} aria-current={dominio === current ? "page" : undefined}>
                {dominio}
              </Link>
              {dominio === own ? <span className="oml-chip">{t("yourSite")}</span> : null}
            </span>
            <span className="oml-s">{backlinks ? t("compareSites", { n: backlinks.domains, count: number.format(backlinks.domains) }) : t("compareUnread")}</span>
            <strong className="dom-compare-value">{backlinks?.authority ?? "—"}</strong>
            <span className="dom-bar" aria-hidden="true">
              {backlinks ? <i style={{ width: `${backlinks.authority}%` }} /> : null}
            </span>
          </li>
        ))}
      </ul>
      {sites.length < 2 ? <p className="oml-p">{t("compareEmpty")}</p> : null}
      <div className="dom-card-end">{children}</div>
    </section>
  );
}
