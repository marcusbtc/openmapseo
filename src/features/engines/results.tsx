import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { ReviewsResult, HotelResult } from "@/features/engines/analyses";

import "./engine.css";
import "./result-screens.css";

type T = Awaited<ReturnType<typeof getTranslations<"app.motores">>>;

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Bars({ rows, bad }: { rows: Array<{ label: string; value: number; text?: string }>; bad?: (n: number) => boolean }) {
  const max = Math.max(1, ...rows.map((l) => l.value));
  return (
    <ul className="cx-result-bars">
      {rows.map((l, n) => (
        <li key={`${l.label}-${n}`}>
          <span className="cx-result-bars-label">{l.label}</span>
          <span className={`cx-result-track${bad?.(n) ? " cx-result-track--bad" : ""}`} aria-hidden="true">
            <i style={{ ["--part" as string]: pct(l.value, max) }} />
          </span>
          <span className="cx-result-bars-value">{l.text ?? l.value}</span>
        </li>
      ))}
    </ul>
  );
}

async function monthFormat() {
  const f = new Intl.DateTimeFormat(await getLocale(), { month: "short", year: "2-digit", timeZone: "UTC" });
  return (m: string) => f.format(new Date(`${m}-01T00:00:00Z`));
}

async function integerFormat() {
  const f = new Intl.NumberFormat(await getLocale(), { maximumFractionDigits: 0 });
  return (n: number) => f.format(n);
}

async function ratingFormat() {
  const f = new Intl.NumberFormat(await getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (n: number) => f.format(n);
}

type Fact = { label: string; value: string; note?: string | null };

const share = (t: T, label: string, p: number, whole: number): Fact => ({ label, value: `${pct(p, whole)}%`, note: t("ofTotal", { part: p, whole }) });

function NumberHeader({ title, summary, number, label }: { title: string | null; summary: string; number: string; label: string }) {
  return (
    <section className="oml-card cx-reviews-header" data-summary="">
      <div className="oml-col cx-reviews-header-text">
        {title ? <h2 className="oml-h2">{title}</h2> : null}
        <p className="oml-s">{summary}</p>
      </div>
      <div className="cx-reviews-header-number">
        <p className="oml-num oml-num-xl">{number}</p>
        <p className="oml-s">{label}</p>
      </div>
    </section>
  );
}

function MapTiles({ facts }: { facts: Array<Fact | null> }) {
  const shown = facts.filter((fact): fact is Fact => fact !== null);
  if (!shown.length) return null;
  return (
    <dl className="oml-g4 cx-reviews-tiles">
      {shown.map((fact) => (
        <div key={fact.label} className="oml-tile">
          <dt className="oml-s">{fact.label}</dt>
          <dd className="cx-reviews-value">
            <span className="cx-reviews-figure">{fact.value}</span>
            {fact.note ? <span className="oml-s">{fact.note}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Card({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`oml-card cx-reviews-card${wide ? " cx-reviews-card--wide" : ""}`}>
      <h3 className="oml-h3">{title}</h3>
      {children}
    </section>
  );
}

export async function ReviewsResultView({ r }: { r: ReviewsResult }) {
  const t = await getTranslations("app.motores");
  const month = await monthFormat();
  const rating = await ratingFormat();
  const n = r.coletadas;
  return (
    <div className="cx-result cx-reviews" data-result-kind="reviews">
      <NumberHeader
        title={r.nome}
        summary={t("rSummary", { collected: n, total: r.total })}
        number={r.nota === null ? String(n) : rating(r.nota)}
        label={r.nota === null ? t("rRead") : t("avgRating")}
      />
      <MapTiles
        facts={[
          share(t, t("rAnswered"), r.respondidas, n),
          r.tempoRespostaDias === null ? null : { label: t("rReplyTime"), value: t("days", { n: r.tempoRespostaDias }) },
          share(t, t("rWithText"), r.comTexto, n),
          share(t, t("rWithPhotos"), r.comFotos, n),
          share(t, t("rLocalGuides"), r.localGuides, n),
        ]}
      />
      <div className="oml-g2 cx-reviews-grid">
        <Card title={t("rStars")}>
          <Bars rows={(["5", "4", "3", "2", "1"] as const).map((k) => ({ label: `${k}★`, value: r.porEstrela[k] }))} bad={(i) => i >= 3} />
        </Card>
        {r.termos.length ? (
          <Card title={t("rTerms")}>
            <Bars rows={r.termos.map((x) => ({ label: x.termo, value: x.n }))} />
          </Card>
        ) : null}
        {r.porMes.length ? (
          <Card title={t("rPerMonth")}>
            <Bars rows={r.porMes.map((m) => ({ label: month(m.mes), value: m.n }))} />
          </Card>
        ) : null}
        {r.porMes.length ? (
          <Card title={t("rAvgMonth")}>
            <Bars rows={r.porMes.map((m) => ({ label: month(m.mes), value: m.media, text: rating(m.media) }))} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

export async function HotelResultView({ r }: { r: HotelResult }) {
  const t = await getTranslations("app.motores");
  const rating = await ratingFormat();
  const integer = await integerFormat();
  const summary = r.estrelas ? t("hStars", { n: r.estrelas }) : t("hSummary", { n: integer(r.avaliacoes ?? 0) });
  return (
    <div className="cx-result cx-reviews" data-result-kind="hotel">
      <NumberHeader
        title={r.nome}
        summary={r.nota === null || !r.estrelas ? summary : `${summary} · ${t("hSummary", { n: integer(r.avaliacoes ?? 0) })}`}
        number={r.nota === null ? integer(r.avaliacoes ?? 0) : rating(r.nota)}
        label={r.nota === null ? t("hReviews") : t("avgRating")}
      />
      <MapTiles
        facts={r.otherSites.map((o) => (o.nota === null ? null : { label: o.site, value: rating(o.nota), note: o.votes ? t("hVotes", { n: integer(o.votes) }) : null }))}
      />
      <div className="oml-g2 cx-reviews-grid">
        <Card title={t("hDist")}>
          <Bars rows={[...r.distribution].reverse().map((d) => ({ label: `${d.estrelas}★`, value: d.parte }))} bad={(i) => i >= 3} />
        </Card>
        <Card title={t("hAspects")}>
          {r.aspects.length ? (
            <Bars
              rows={r.aspects.map((a) => ({
                label: a.titulo,
                value: pct(a.positivas, a.total),
                text: t("hAspectLine", { pct: pct(a.positivas, a.total), neg: a.negativas }),
              }))}
            />
          ) : (
            <p className="cx-result-meta">{t("hNoAspects")}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
