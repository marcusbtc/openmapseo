import { Building2, Globe, MessageSquare, Star, Trophy } from "lucide-react";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { compare, distanceKm, readingMap, segmentAverage, type Comparison, type CompetitorsReading, type Tom } from "@/features/competitors/model";
import Link from "@/ui/app/link";

const TONE_CLASS: Record<Tom, string> = { ok: "oml-ok", aviso: "oml-warn", ruim: "oml-bad" };

function NumberValue({ rotulo, valor, nota, tom, icon, accent = false }: { rotulo: string; valor: ReactNode; nota: ReactNode; tom: Tom; icon: ReactNode; accent?: boolean }) {
  return (
    <div className="cc-measure" data-tone={tom} data-accent={accent ? "true" : undefined}>
      <dt className="oml-s oml-tile-head">
        <span>{rotulo}</span>
        <span className="oml-tile-icon cc-measure-icon" aria-hidden="true">
          {icon}
        </span>
      </dt>
      <dd className="oml-num cc-measure-value">{valor}</dd>
      <dd className={`oml-s cc-measure-note ${TONE_CLASS[tom]}`}>{nota}</dd>
    </div>
  );
}

function TopNumbers({ items, t, locale }: { items: Comparison[]; t: Translate; locale: string }) {
  const um = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  return (
    <dl className="oml-card oml-flush cc-measures">
      {items.map((c) => {
        switch (c.chave) {
          case "posicao":
            return (
              <NumberValue
                key={c.chave}
                rotulo={t("posLabel")}
                tom={c.tom}
                icon={<Trophy size={15} strokeWidth={1.85} />}
                accent
                valor={c.posicao === null ? "—" : t("posValue", { n: c.posicao })}
                nota={c.posicao === null ? t("posOutNote", { total: c.buscados }) : t("posNote", { total: c.buscados })}
              />
            );
          case "nota": {
            const average = c.media === null ? null : um.format(c.media);
            const rating =
              c.difference === null || average === null
                ? t("noAverage")
                : c.difference > 0
                  ? t("rateAbove", { n: um.format(c.difference), average })
                  : c.difference < 0
                    ? t("rateBelow", { n: um.format(-c.difference), average })
                    : t("rateSame", { average });
            return <NumberValue key={c.chave} rotulo={t("rateLabel")} tom={c.tom} icon={<Star size={15} strokeWidth={1.85} />} valor={c.voce === null ? "—" : um.format(c.voce)} nota={rating} />;
          }
          case "avaliacoes": {
            const average = c.media === null ? null : integer.format(c.media);
            const rating =
              c.difference === null || average === null
                ? t("noAverage")
                : c.difference > 0
                  ? t("reviewsAbove", { n: integer.format(c.difference), average })
                  : c.difference < 0
                    ? t("reviewsBelow", { n: integer.format(-c.difference), average })
                    : t("reviewsSame", { average });
            return <NumberValue key={c.chave} rotulo={t("reviewsLabel")} tom={c.tom} icon={<MessageSquare size={15} strokeWidth={1.85} />} valor={c.voce === null ? "—" : integer.format(c.voce)} nota={rating} />;
          }
          case "site":
            return (
              <NumberValue
                key={c.chave}
                rotulo={t("siteLabel")}
                tom={c.tom}
                icon={<Globe size={15} strokeWidth={1.85} />}
                valor={c.temSite ? t("yes") : t("no")}
                nota={t("siteNote", { withSite: c.comSite, total: c.total })}
              />
            );
        }
      })}
    </dl>
  );
}

function MapView({ leitura, t }: { leitura: CompetitorsReading; t: Translate }) {
  const map = readingMap(leitura);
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
          const label = p.voce
            ? p.posicao === null
              ? t("mapYouOut", { total: leitura.searched, name: p.nome })
              : t("mapYouPin", { name: p.nome })
            : t("mapPin", { n: p.posicao ?? 0, name: p.nome });
          return (
            <span key={p.chave} className={p.voce ? "oml-pin oml-you oml-pin-label oml-pin-phone-s cc-pin" : "oml-pin oml-pin-phone-s cc-pin"} data-you={p.voce ? "true" : undefined} role="img" aria-label={label} title={label} style={{ left: `${p.left}%`, top: `${p.topo}%` }}>
              {p.voce ? t("mapYou") : p.posicao}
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

function Table({ leitura, t, locale }: { leitura: CompetitorsReading; t: Translate; locale: string }) {
  const media = segmentAverage(leitura.competitors);
  const um = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const { you: voce } = leitura;
  const origin = typeof voce.latitude === "number" && typeof voce.longitude === "number" ? { latitude: voce.latitude, longitude: voce.longitude } : null;
  const distance = (c: { latitude: number | null; longitude: number | null }) =>
    origin && typeof c.latitude === "number" && typeof c.longitude === "number" ? t("km", { n: km.format(distanceKm(origin, { latitude: c.latitude, longitude: c.longitude })) }) : "—";
  const sim = t("yes");
  const no = t("no");
  const competitorMax = Math.max(0, ...leitura.competitors.map((c) => c.reviewCount ?? 0));
  const maxReviews = Math.max(competitorMax, voce.reviewCount ?? 0);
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
            {leitura.competitors.map((c) => (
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
                <td className="oml-mono">{c.rating === null ? "—" : um.format(c.rating)}</td>
                <td className="oml-mono">
                  <ReviewCell count={c.reviewCount} max={maxReviews} formatted={c.reviewCount === null ? "—" : integer.format(c.reviewCount)} />
                </td>
                <td>
                  <PresencePill present={Boolean(c.site)} yes={sim} no={no} />
                </td>
                <td>
                  <PresencePill present={Boolean(c.phone)} yes={sim} no={no} />
                </td>
                <td className="oml-mono cc-c-short">{distance(c)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-you="">
              <td className="cc-c-pos">{voce.rank === null ? "—" : <span className="oml-pin oml-you">{voce.rank}</span>}</td>
              <th scope="row" className="cc-c-name">
                {voce.name} <span className="oml-tag cc-you">{t("you")}</span>
              </th>
              <td className="oml-mono">{voce.rating === null ? "—" : um.format(voce.rating)}</td>
              <td className="oml-mono">
                <ReviewCell count={voce.reviewCount} max={maxReviews} formatted={voce.reviewCount === null ? "—" : integer.format(voce.reviewCount)} />
              </td>
              <td>
                <PresencePill present={voce.hasSite} yes={sim} no={no} />
              </td>
              <td aria-hidden="true" />
              <td aria-hidden="true" />
            </tr>
            <tr data-average="">
              <td className="cc-c-pos" />
              <th scope="row" className="cc-c-name">
                {t("avgRow")}
              </th>
              <td className="oml-mono">{media.nota === null ? "—" : um.format(media.nota)}</td>
              <td className="oml-mono">
                <ReviewCell count={media.avaliacoes} max={maxReviews} formatted={media.avaliacoes === null ? "—" : integer.format(media.avaliacoes)} />
              </td>
              <td className="oml-mono cc-c-short">{t("ofTotal", { n: media.comSite, total: media.total })}</td>
              <td className="oml-mono cc-c-short">{t("ofTotal", { n: media.withPhone, total: media.total })}</td>
              <td aria-hidden="true" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

export function CompetitorsScreen({ leitura, t, locale }: { leitura: CompetitorsReading; t: Translate; locale: string }) {
  const media = segmentAverage(leitura.competitors);
  return (
    <div className="cc-stack" data-example-screen={leitura.source === "exemplo" ? "true" : undefined}>
      <div className="cc-body">
        <MapView leitura={leitura} t={t} />
        <TopNumbers items={compare(leitura, media)} t={t} locale={locale} />
      </div>

      <Table leitura={leitura} t={t} locale={locale} />

      <p className="oml-s cc-read">
        {t("readText")} <Link href="/app/grid">{t("gridLink")}</Link>
      </p>
    </div>
  );
}
