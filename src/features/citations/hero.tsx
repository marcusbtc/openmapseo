import { Building2, MapPin, Phone, type LucideIcon } from "lucide-react";
import type { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { NapBase } from "@/features/citations/check";
import { Monogram } from "@/features/citations/monogram";
import { LANES, type Lane, type LaneItem, type Standing } from "@/features/citations/standing";
import { CopyButton } from "@/ui/app/copy-button";

export type CitationTexts = Awaited<ReturnType<typeof getTranslations<"app.citations">>>;

function SourceCard({ nap, t }: { nap: NapBase; t: CitationTexts }) {
  const facts: Array<[LucideIcon, string, string | null, string]> = [
    [Building2, t("name"), nap.name, ""],
    [MapPin, t("address"), nap.address, t("missingAddress")],
    [Phone, t("phone"), nap.phone, t("missingPhone")],
  ];
  return (
    <section className="cit-source" aria-labelledby="cit-source">
      <div className="cit-source-head">
        <h2 className="oml-h3" id="cit-source">
          {t("napTitle")}
        </h2>
        <CopyButton text={[nap.name, nap.address, nap.phone].filter(Boolean).join("\n")} label={t("copyNap")} iconOnly />
      </div>
      <dl className="cit-facts">
        {facts.map(([Icon, label, value, missing]) => (
          <div key={label}>
            <dt>
              <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
              <span className="cx-only-reader">{label}</span>
            </dt>
            <dd>{value ?? <span className="oml-bad">{missing}</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function LaneRow({ lane, items, t }: { lane: Lane; items: LaneItem[]; t: CitationTexts }) {
  return (
    <li className="cit-lane" data-lane={lane}>
      <span className="cit-lane-name">
        <strong>
          {t(`lanes.${lane}.name`)} <span>{items.length}</span>
        </strong>
        <span>{t(`lanes.${lane}.hint`)}</span>
      </span>
      {items.length ? (
        <ul className="cit-chips">
          {items.map((item) => (
            <li key={item.id}>
              <a className="cit-chip" href={item.url} target="_blank" rel="noopener noreferrer nofollow" title={item.title ?? undefined} aria-label={t(lane === "missing" ? "openSignup" : "openListingOf", { name: item.name })}>
                <Monogram name={item.name} />
                {item.name}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <span className="cit-quiet">{t("laneNone")}</span>
      )}
    </li>
  );
}

function LaneBar({ lanes }: { lanes: Record<Lane, LaneItem[]> }) {
  return (
    <span className="cit-bar" aria-hidden="true">
      {LANES.flatMap((lane) => lanes[lane].map((item) => <i key={item.id} data-lane={lane} />))}
    </span>
  );
}

function Change({ change, t }: { change: number | null; t: CitationTexts }) {
  if (change === null) return null;
  const direction = change > 0 ? "up" : change < 0 ? "down" : "same";
  return (
    <p className="cit-change" data-direction={direction}>
      {t(`change.${direction}`, { n: Math.abs(change) })}
    </p>
  );
}

export function CitationHero({ nap, lanes, standing, total, t, children }: { nap: NapBase; lanes: Record<Lane, LaneItem[]> | null; standing: Standing | null; total: LaneItem[]; t: CitationTexts; children: ReactNode }) {
  return (
    <section className="oml-hero cit-hero" aria-labelledby="cit-standing">
      <div className="oml-hero-panel">
        {standing ? (
          <>
            <p className="cit-score">
              {standing.matching}
              <span>{t("scoreOf", { total: standing.total })}</span>
            </p>
            <h2 className="cit-score-text" id="cit-standing">
              {t("scoreText", { n: standing.matching })}
            </h2>
            <Change change={standing.change} t={t} />
            {lanes ? <LaneBar lanes={lanes} /> : null}
          </>
        ) : (
          <>
            <h2 className="cit-pitch" id="cit-standing">
              {t("startTitle")}
            </h2>
            <p className="cit-score-text">{t("startText", { total: total.length })}</p>
          </>
        )}
        <div className="cit-panel-end">{children}</div>
      </div>
      <div className="cit-stage">
        <SourceCard nap={nap} t={t} />
        {lanes ? (
          <ol className="cit-lanes">
            {LANES.map((lane) => (
              <LaneRow key={lane} lane={lane} items={lanes[lane]} t={t} />
            ))}
          </ol>
        ) : (
          <div className="cit-waiting">
            <p className="cit-quiet">{t("startDirectories")}</p>
            <ul className="cit-chips">
              {total.map((item) => (
                <li key={item.id} className="cit-chip" data-waiting="">
                  <Monogram name={item.name} />
                  {item.name}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
