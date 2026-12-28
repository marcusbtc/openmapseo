"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import { DEFAULT_SIZE, RANK_BAND_ATTR, type RankBand } from "@/features/grid/model";
import { MapStage } from "@/features/home/map-stage";
import { stageOf, type StageArea } from "@/features/home/street-map";
import { foldKey } from "@/features/keywords/types";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";

import { intentOf } from "./cluster";
import type { ListSetup } from "./list-setup";
import type { KeywordItem } from "./model";
import { bandCounts, positionOf, type WordPosition } from "./overview";

const POINTS = DEFAULT_SIZE * DEFAULT_SIZE;
const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];

export type WordReading = { read: () => void; reading: boolean; busy: boolean; problem: string | null };

export function OpenMap({ place, title, text }: { place: StageArea; title: string; text: string }) {
  const dashboard = useTranslations("app.dashboard");
  return (
    <div className="kl-map">
      <section className="db-hero" aria-label={title}>
        <MapStage stage={stageOf(place)} pins={null} label={dashboard("mapOpenAria", { n: POINTS })} />
        <div className="db-panel kl-hint">
          <h2 className="db-panel-title">{title}</h2>
          <p className="db-panel-text">{text}</p>
        </div>
      </section>
    </div>
  );
}

export function WordMap({ item, setup, reading }: { item: KeywordItem; setup: ListSetup; reading: WordReading }) {
  const position = positionOf(setup.list.positions, item.keyword);
  return (
    <div className="kl-map" data-keyword-map={item.keyword}>
      {position ? <MeasuredWord item={item} position={position} setup={setup} /> : <UnmeasuredWord item={item} setup={setup} reading={reading} />}
    </div>
  );
}

function Hero({ stage, keyword, children }: { stage: ReactNode; keyword: string; children: ReactNode }) {
  const dashboard = useTranslations("app.dashboard");
  return (
    <section className="db-hero" aria-label={keyword}>
      {stage}
      <div className="db-panel">
        <p className="db-search">
          <span className="db-quiet">{dashboard("searchLabel")}</span>
          <strong>{keyword}</strong>
        </p>
        {children}
      </div>
    </section>
  );
}

function MeasuredWord({ item, position, setup }: { item: KeywordItem; position: WordPosition; setup: ListSetup }) {
  const t = useTranslations("app.keywordLists");
  const dashboard = useTranslations("app.dashboard");
  const { list, canSchedule } = setup;
  const { map, change, top3Percent, readOn, readingId, rank } = position;
  const bands = bandCounts(map.pins);
  const direction = !change?.points ? "same" : change.points > 0 ? "up" : "down";
  const note = !change ? t("readOn", { date: readOn }) : change.points ? dashboard("pointsSince", { n: Math.abs(change.points), date: change.since }) : dashboard("sameSince", { date: change.since });
  const gridHref = `/app/grid?leitura=${encodeURIComponent(readingId)}`;
  const offerSchedule = canSchedule && !list.scheduled.includes(foldKey(item.keyword));
  return (
    <Hero keyword={item.keyword} stage={<MapStage stage={stageOf(map)} pins={map.pins} label={dashboard("mapAria", { keyword: item.keyword, percent: `${top3Percent}%` })} />}>
      <div aria-live="polite">
        <p className="db-percent">{top3Percent}%</p>
        <p className="db-percent-text">{dashboard("mapSentence")}</p>
        <p className="db-quiet db-since" data-direction={direction}>
          {direction === "up" ? <ArrowUp size={16} aria-hidden="true" /> : direction === "down" ? <ArrowDown size={16} aria-hidden="true" /> : null}
          {note}
        </p>
      </div>
      <div className="db-split" aria-hidden="true">
        {BANDS.filter((band) => bands[band]).map((band) => (
          <i key={band} data-band={RANK_BAND_ATTR[band]} style={{ flexGrow: bands[band] }} />
        ))}
      </div>
      <Facts item={item} setup={setup} average={rank === null ? t("averageOutside") : String(rank)} />
      <div className="db-panel-end">
        <p className="db-quiet">{dashboard("nextLabel")}</p>
        <p className="db-next">{dashboard(offerSchedule ? "nextSchedule" : "nextGrid")}</p>
        {offerSchedule ? (
          <>
            <Link className="oml-btn" href={`/app/grid/scheduled/new?list=${encodeURIComponent(list.id)}&q=${encodeURIComponent(item.keyword)}`}>
              {t("scheduleAction")}
            </Link>
            <Link className="db-panel-link" href={gridHref}>
              {t("whoIsAbove")}
            </Link>
          </>
        ) : (
          <Link className="oml-btn" href={gridHref}>
            {dashboard("nextGridAction")}
          </Link>
        )}
      </div>
    </Hero>
  );
}

function UnmeasuredWord({ item, setup, reading }: { item: KeywordItem; setup: ListSetup; reading: WordReading }) {
  const t = useTranslations("app.keywordLists");
  const dashboard = useTranslations("app.dashboard");
  const { businessId, canWrite, place } = setup;
  return (
    <Hero keyword={item.keyword} stage={<MapStage stage={stageOf(place)} pins={null} label={dashboard("mapOpenAria", { n: POINTS })} />}>
      <h2 className="db-panel-title kl-ask">{t("unmeasuredTitle")}</h2>
      <p className="db-panel-text">{businessId ? dashboard("firstBody", { n: POINTS }) : t("noBusiness")}</p>
      <Facts item={item} setup={setup} average={null} />
      <div className="db-panel-end">
        {!businessId ? (
          <OpenOnly to="/app/connections/businesses" instead={<AskManager className="db-panel-text" />}>
            <Link className="oml-btn" href="/app/connections/businesses">
              {dashboard("startChoose")}
            </Link>
          </OpenOnly>
        ) : canWrite ? (
          <Measure setup={setup} reading={reading} />
        ) : (
          <p className="db-panel-text">{t("measureReadOnly")}</p>
        )}
      </div>
    </Hero>
  );
}

function Measure({ setup, reading }: { setup: ListSetup; reading: WordReading }) {
  const t = useTranslations("app.keywordLists");
  const dashboard = useTranslations("app.dashboard");
  const grid = useTranslations("app.grid");
  const { credits, balance, mustAddCredits } = setup.measuring;
  return (
    <>
      {reading.problem ? (
        <p className="db-problem" role="alert">
          {reading.problem}
        </p>
      ) : null}
      {mustAddCredits ? (
        <Link className="oml-btn" href={PURCHASE_PATH}>
          {grid("addCredits")}
        </Link>
      ) : (
        <button type="button" className="oml-btn" disabled={reading.busy} aria-busy={reading.reading} onClick={reading.read} data-keyword-measure="">
          {reading.reading ? dashboard("firstReading") : t("measure")}
        </button>
      )}
      <WhenBilling uses="data">
        <p className="db-quiet db-price">{dashboard("firstPrice", { credits, balance })}</p>
      </WhenBilling>
    </>
  );
}

function Facts({ item, setup, average }: { item: KeywordItem; setup: ListSetup; average: string | null }) {
  const t = useTranslations("app.keywordLists");
  const locale = useLocale();
  const intent = intentOf(item.keyword, setup.list.city);
  const facts = [
    ...(item.volume === null ? [] : [{ label: t("factSearches"), value: item.volume ? new Intl.NumberFormat(locale).format(item.volume) : t("volumeLow") }]),
    ...(average === null ? [] : [{ label: t("average"), value: average }]),
    ...(intent === "general" ? [] : [{ label: t("factWants"), value: t(`wants.${intent}`) }]),
    ...(item.cpc === null ? [] : [{ label: t("factClick"), value: new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(item.cpc) }]),
  ];
  if (!facts.length) return null;
  return (
    <dl className="kl-facts">
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
