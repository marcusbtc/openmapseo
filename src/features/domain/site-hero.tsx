import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";

import { BANDS, countBands, strongestFirst } from "./board";
import { LinkOrbit } from "./link-orbit";
import type { AnalysisView } from "./store";
import type { DomainTexts } from "./texts";

export type Previous = { value: number; when: string } | null;

export function Change({ now, previous, format, t }: { now: number; previous: Previous; format: (value: number) => string; t: DomainTexts }) {
  if (!previous) return null;
  const change = now - previous.value;
  if (change === 0) return <p className="dom-change">{t("changeNone", { when: previous.when })}</p>;
  const Arrow = change > 0 ? ArrowUp : ArrowDown;
  return (
    <p className="dom-change" data-direction={change > 0 ? "up" : "down"}>
      <Arrow size={15} strokeWidth={2.2} aria-hidden="true" />
      {t(change > 0 ? "changeUp" : "changeDown", { n: format(Math.abs(change)), when: previous.when })}
    </p>
  );
}

export function SiteHero({ analysis, previous, readAt, number, t, children }: { analysis: AnalysisView; previous: Previous; readAt: string; number: Intl.NumberFormat; t: DomainTexts; children: ReactNode }) {
  const links = analysis.backlinks;
  const items = strongestFirst(links?.items ?? []);
  const bands = countBands(items);
  return (
    <section className="oml-hero dom-hero" aria-labelledby="dom-strength">
      <div className="oml-hero-panel">
        {links ? (
          <>
            <p className="dom-score">
              {links.authority}
              <span>{t("strengthOf")}</span>
            </p>
            <h2 className="dom-score-text" id="dom-strength">
              {t("strengthText", { domain: analysis.domain })}
            </h2>
            <Change now={links.authority} previous={previous} format={(value) => number.format(value)} t={t} />
            <p className="dom-total">
              <strong>{number.format(links.domains)}</strong> {t("sitesLinking", { n: links.domains })}
            </p>
            {items.length ? (
              <>
                {links.domains > items.length ? <p className="dom-quiet">{t("bandsAmong", { n: items.length })}</p> : null}
                <span className="dom-mix" aria-hidden="true">
                  {BANDS.filter((band) => bands[band]).map((band) => (
                    <i key={band} data-band={band} style={{ flexGrow: bands[band] }} />
                  ))}
                </span>
                <dl className="dom-bands">
                  {BANDS.map((band) => (
                    <div key={band} data-band={band}>
                      <dt>{t(`bands.${band}`)}</dt>
                      <dd>{bands[band]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
          </>
        ) : (
          <>
            <h2 className="dom-score-text" id="dom-strength">
              {t("strengthMissing", { domain: analysis.domain })}
            </h2>
            <p className="dom-quiet">{analysis.withoutSignature ? t("noSubscription") : t("partFailed")}</p>
          </>
        )}
        <div className="dom-panel-end">
          {children}
          <p className="dom-quiet">{t("readAt", { when: readAt })}</p>
        </div>
      </div>
      <LinkOrbit domain={analysis.domain} links={items} total={links?.domains ?? 0} t={t} />
    </section>
  );
}
