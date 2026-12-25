import { Building2, Globe, MessageSquare, Star, Trophy } from "lucide-react";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { compare, distanceKm, readingMap, segmentAverage, type Comparison, type CompetitorsReading, type Tone } from "@/features/competitors/model";
import Link from "@/ui/app/link";

const TONE_CLASS: Record<Tone, string> = { ok: "oml-ok", aviso: "oml-warn", ruim: "oml-bad" };

function NumberValue({ label, value, note, tone, icon, accent = false }: { label: string; value: ReactNode; note: ReactNode; tone: Tone; icon: ReactNode; accent?: boolean }) {
  return (
    <div className="cc-measure" data-tone={tone} data-accent={accent ? "true" : undefined}>
      <dt className="oml-s oml-tile-head">
        <span>{label}</span>
        <span className="oml-tile-icon cc-measure-icon" aria-hidden="true">
          {icon}
        </span>
      </dt>
      <dd className="oml-num cc-measure-value">{value}</dd>
      <dd className={`oml-s cc-measure-note ${TONE_CLASS[tone]}`}>{note}</dd>
    </div>
  );
}

function TopNumbers({ items, t, locale }: { items: Comparison[]; t: Translate; locale: string }) {
  const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  return (
    <dl className="oml-card oml-flush cc-measures">
      {items.map((c) => {
        switch (c.key) {
          case "posicao":
            return (
              <NumberValue
                key={c.key}
                label={t("posLabel")}
                tone={c.tone}
                icon={<Trophy size={15} strokeWidth={1.85} />}
                accent
                value={c.rank === null ? "—" : t("posValue", { n: c.rank })}
                note={c.rank === null ? t("posOutNote", { total: c.searched }) : t("posNote", { total: c.searched })}
              />
            );
          case "nota": {
            const average = c.average === null ? null : oneDecimal.format(c.average);
            const note =
              c.difference === null || average === null
                ? t("noAverage")
                : c.difference > 0
                  ? t("rateAbove", { n: oneDecimal.format(c.difference), average })
                  : c.difference < 0
                    ? t("rateBelow", { n: oneDecimal.format(-c.difference), average })
                    : t("rateSame", { average });
            return <NumberValue key={c.key} label={t("rateLabel")} tone={c.tone} icon={<Star size={15} strokeWidth={1.85} />} value={c.you === null ? "—" : oneDecimal.format(c.you)} note={note} />;
          }
          case "avaliacoes": {
            const average = c.average === null ? null : integer.format(c.average);
            const note =
              c.difference === null || average === null
                ? t("noAverage")
                : c.difference > 0
                  ? t("reviewsAbove", { n: integer.format(c.difference), average })
                  : c.difference < 0
                    ? t("reviewsBelow", { n: integer.format(-c.difference), average })
                    : t("reviewsSame", { average });
            return <NumberValue key={c.key} label={t("reviewsLabel")} tone={c.tone} icon={<MessageSquare size={15} strokeWidth={1.85} />} value={c.you === null ? "—" : integer.format(c.you)} note={note} />;
          }
          case "site":
            return (
              <NumberValue
                key={c.key}
                label={t("siteLabel")}
                tone={c.tone}
                icon={<Globe size={15} strokeWidth={1.85} />}
                value={c.hasSite ? t("yes") : t("no")}
                note={t("siteNote", { withSite: c.withSite, total: c.total })}
              />
            );
        }
      })}
    </dl>
  );
}

function MapView({ reading, t }: { reading: CompetitorsReading; t: Translate }) {
  const map = readingMap(reading);
  if (!map) {
    return (
      <section className="oml-empty cc-map-frame">
        <p className="oml-s">{t("mapNone")}</p>
      </section>
    );
  }
  const { mosaic, pins, noPlace } = map;
  return (
    <section className="cc-map-frame" aria-label={t("mapAria")}>
      <div className="cc-map" style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
        <div className="cc-tiles" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`, gridTemplateRows: `repeat(${mosaic.linhas}, 1fr)` }}>
          {mosaic.tiles.map((a) => (
            <img key={`${a.x}-${a.y}`} alt="" src={a.url} width={256} height={256} />
          ))}
        </div>
        {pins.map((p) => {
          const label = p.you
            ? p.rank === null
              ? t("mapYouOut", { total: reading.searched, name: p.name })
              : t("mapYouPin", { name: p.name })
            : t("mapPin", { n: p.rank ?? 0, name: p.name });
          return (
            <span key={p.key} className={p.you ? "oml-pin oml-you oml-pin-label oml-pin-phone-s cc-pin" : "oml-pin oml-pin-phone-s cc-pin"} data-you={p.you ? "true" : undefined} role="img" aria-label={label} title={label} style={{ left: `${p.left}%`, top: `${p.topo}%` }}>
              {p.you ? t("mapYou") : p.rank}
            </span>
          );
        })}
      </div>
      <div className="cc-map-footer">
        <ul className="cc-map-legend" aria-label={t("mapAria")}>
          <li>
            <span className="cc-legend-pin" data-you="true" aria-hidden="true" />
            <span>{t("mapYou")}</span>
          </li>
          <li>
            <span className="cc-legend-pin" aria-hidden="true" />
            <span>{t("title")}</span>
          </li>
        </ul>
        <p className="oml-s cc-map-note">
          {noPlace > 0 ? `${t("mapMissing", { n: noPlace })} ` : null}
          {t("mapCredit")} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
        </p>
      </div>
    </section>
  );
}

function PresencePill({ present, yes, no }: { present: boolean; yes: string; no: string }) {
  return <span className={present ? "oml-chip oml-ok" : "oml-chip"}>{present ? yes : no}</span>;
}

function ReviewCell({ count, max, formatted }: { count: number | null; max: number; formatted: string }) {
  if (count === null) return "—";
  const width = max > 0 && count > 0 ? Math.max(4, Math.min(100, Math.round((count / max) * 100))) : 0;
  return (
    <span className="cc-reviews-cell">
      <span>{formatted}</span>
      {max > 0 ? (
        <span className="cc-reviews-rail" aria-hidden="true">
          <i style={{ width: `${width}%` }} />
        </span>
      ) : null}
    </span>
  );
}

function Table({ reading, t, locale }: { reading: CompetitorsReading; t: Translate; locale: string }) {
  const average = segmentAverage(reading.competitors);
  const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const { you } = reading;
  const origin = typeof you.latitude === "number" && typeof you.longitude === "number" ? { latitude: you.latitude, longitude: you.longitude } : null;
  const distance = (c: { latitude: number | null; longitude: number | null }) =>
    origin && typeof c.latitude === "number" && typeof c.longitude === "number" ? t("km", { n: km.format(distanceKm(origin, { latitude: c.latitude, longitude: c.longitude })) }) : "—";
  const yes = t("yes");
  const no = t("no");
  const competitorMax = Math.max(0, ...reading.competitors.map((c) => c.reviewCount ?? 0));
  const maxReviews = Math.max(competitorMax, you.reviewCount ?? 0);
  return (
    <section className="oml-card" aria-labelledby="cc-tabela-titulo">
      <h2 id="cc-tabela-titulo" className="oml-h2 oml-section-title">
        <span className="oml-section-icon" aria-hidden="true">
          <Building2 size={15} strokeWidth={1.85} />
        </span>
        <span>{t("tableTitle")}</span>
      </h2>
      <div className="oml-t-scroll">
        <table className="oml-t oml-t-tabular cc-table">
          <thead>
            <tr>
              <th scope="col" className="cc-c-pos">
                {t("colPos")}
              </th>
              <th scope="col">{t("colBusiness")}</th>
              <th scope="col">{t("colRating")}</th>
              <th scope="col">{t("colReviews")}</th>
              <th scope="col">{t("colSite")}</th>
              <th scope="col">{t("colPhone")}</th>
              <th scope="col">{t("colDistance")}</th>
            </tr>
          </thead>
          <tbody>
            {reading.competitors.map((c) => (
              <tr key={c.placeId || c.rank}>
                <td className="cc-c-pos">
                  <span className="oml-pin">{c.rank}</span>
                </td>
                <th scope="row" className="cc-c-name">
                  {c.mapsLink ? (
                    <a href={c.mapsLink} target="_blank" rel="noopener noreferrer" title={t("openMaps")}>
                      {c.name}
                    </a>
                  ) : (
                    c.name
                  )}
                  {c.category ? <span className="oml-s cc-category">{c.category}</span> : null}
                </th>
                <td className="oml-mono">{c.rating === null ? "—" : oneDecimal.format(c.rating)}</td>
                <td className="oml-mono">
                  <ReviewCell count={c.reviewCount} max={maxReviews} formatted={c.reviewCount === null ? "—" : integer.format(c.reviewCount)} />
                </td>
                <td>
                  <PresencePill present={Boolean(c.site)} yes={yes} no={no} />
                </td>
                <td>
                  <PresencePill present={Boolean(c.phone)} yes={yes} no={no} />
                </td>
                <td className="oml-mono cc-c-short">{distance(c)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-you="">
              <td className="cc-c-pos">{you.rank === null ? "—" : <span className="oml-pin oml-you">{you.rank}</span>}</td>
              <th scope="row" className="cc-c-name">
                {you.name} <span className="oml-tag cc-you">{t("you")}</span>
              </th>
              <td className="oml-mono">{you.rating === null ? "—" : oneDecimal.format(you.rating)}</td>
              <td className="oml-mono">
                <ReviewCell count={you.reviewCount} max={maxReviews} formatted={you.reviewCount === null ? "—" : integer.format(you.reviewCount)} />
              </td>
              <td>
                <PresencePill present={you.hasSite} yes={yes} no={no} />
              </td>
              <td aria-hidden="true" />
              <td aria-hidden="true" />
            </tr>
            <tr data-average="">
              <td className="cc-c-pos" />
              <th scope="row" className="cc-c-name">
                {t("avgRow")}
              </th>
              <td className="oml-mono">{average.rating === null ? "—" : oneDecimal.format(average.rating)}</td>
              <td className="oml-mono">
                <ReviewCell count={average.reviews} max={maxReviews} formatted={average.reviews === null ? "—" : integer.format(average.reviews)} />
              </td>
              <td className="oml-mono cc-c-short">{t("ofTotal", { n: average.withSite, total: average.total })}</td>
              <td className="oml-mono cc-c-short">{t("ofTotal", { n: average.withPhone, total: average.total })}</td>
              <td aria-hidden="true" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export function CompetitorsScreen({ reading, t, locale }: { reading: CompetitorsReading; t: Translate; locale: string }) {
  const average = segmentAverage(reading.competitors);
  return (
    <div className="cc-stack" data-example-screen={reading.source === "exemplo" ? "true" : undefined}>
      <div className="cc-body">
        <MapView reading={reading} t={t} />
        <TopNumbers items={compare(reading, average)} t={t} locale={locale} />
      </div>

      <Table reading={reading} t={t} locale={locale} />

      <p className="oml-s cc-read">
        {t("readText")} <Link href="/app/grid">{t("gridLink")}</Link>
      </p>
    </div>
  );
}
