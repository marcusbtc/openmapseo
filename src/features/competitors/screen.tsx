import Link from "next/link";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { compare, distanceKm, readingMap, segmentAverage, type Comparison, type CompetitorsReading, type Tom } from "@/features/competitors/model";

const TONE_CLASS: Record<Tom, string> = { ok: "oml-ok", aviso: "oml-warn", ruim: "oml-bad" };

function NumberValue({ rotulo, valor, nota, tom }: { rotulo: string; valor: ReactNode; nota: ReactNode; tom: Tom }) {
  return (
    <div className="cc-measure" data-tone={tom}>
      <dt className="oml-s">{rotulo}</dt>
      <dd className="oml-num">{valor}</dd>
      <dd className={`oml-s ${TONE_CLASS[tom]}`}>{nota}</dd>
    </div>
  );
}

function TopNumbers({ items, t, locale }: { items: Comparison[]; t: Translate; locale: string }) {
  const um = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const integer = new Intl.NumberFormat(locale);
  return (
    <dl className="oml-card cc-measures">
      {items.map((c) => {
        switch (c.chave) {
          case "posicao":
            return (
              <NumberValue
                key={c.chave}
                rotulo={t("posLabel")}
                tom={c.tom}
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
            return <NumberValue key={c.chave} rotulo={t("rateLabel")} tom={c.tom} valor={c.voce === null ? "—" : um.format(c.voce)} nota={rating} />;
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
            return <NumberValue key={c.chave} rotulo={t("reviewsLabel")} tom={c.tom} valor={c.voce === null ? "—" : integer.format(c.voce)} nota={rating} />;
          }
          case "site":
            return (
              <NumberValue
                key={c.chave}
                rotulo={t("siteLabel")}
                tom={c.tom}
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
      <p className="oml-s">
        {noPlace > 0 ? `${t("mapMissing", { n: noPlace })} ` : null}
        {t("mapCredit")} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
      </p>
    </section>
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
  return (
    <section className="oml-card" aria-labelledby="cc-tabela-titulo">
      <h2 id="cc-tabela-titulo" className="oml-h2">
        {t("tableTitle")}
      </h2>
      <div className="oml-t-scroll">
        <table className="oml-t cc-table">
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
                <td className="oml-mono">{c.reviewCount === null ? "—" : integer.format(c.reviewCount)}</td>
                <td>{c.site ? sim : no}</td>
                <td>{c.phone ? sim : no}</td>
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
              <td className="oml-mono">{voce.reviewCount === null ? "—" : integer.format(voce.reviewCount)}</td>
              <td>{voce.hasSite ? sim : no}</td>
              <td aria-hidden="true" />
              <td aria-hidden="true" />
            </tr>
            <tr data-average="">
              <td className="cc-c-pos" />
              <th scope="row" className="cc-c-name">
                {t("avgRow")}
              </th>
              <td className="oml-mono">{media.nota === null ? "—" : um.format(media.nota)}</td>
              <td className="oml-mono">{media.avaliacoes === null ? "—" : integer.format(media.avaliacoes)}</td>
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
