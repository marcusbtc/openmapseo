import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { ReviewsResult, CategoriesResult, HotelResult, PostsResult } from "@/features/engines/analyses";

import { PostCard, type CardTexts } from "@/features/posts/post-card";

import "@/features/posts/posts.css";
import "./engine.css";
import "./result-screens.css";

type T = Awaited<ReturnType<typeof getTranslations<"app.motores">>>;

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Bars({ linhas, ruim }: { linhas: Array<{ rotulo: string; valor: number; texto?: string }>; ruim?: (n: number) => boolean }) {
  const max = Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <ul className="cx-result-bars">
      {linhas.map((l, n) => (
        <li key={`${l.rotulo}-${n}`}>
          <span className="cx-result-bars-label">{l.rotulo}</span>
          <span className={`cx-result-track${ruim?.(n) ? " cx-result-track--bad" : ""}`} aria-hidden="true">
            <i style={{ ["--part" as string]: pct(l.valor, max) }} />
          </span>
          <span className="cx-result-bars-value">{l.texto ?? l.valor}</span>
        </li>
      ))}
    </ul>
  );
}

function Block({ titulo, children, wide }: { titulo: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`cx-result-block${wide ? " cx-result-block--wide" : ""}`}>
      <h3>{titulo}</h3>
      {children}
    </section>
  );
}

function Header({ titulo, resumo }: { titulo: string | null; resumo: string }) {
  return (
    <header className="cx-result-header">
      {titulo ? <h2>{titulo}</h2> : null}
      <p className="cx-result-meta">{resumo}</p>
    </header>
  );
}

function Summary({ numero, rotulo, detalhe, facts }: { numero: string; rotulo: string; detalhe?: string | null; facts: Array<[string, string]> }) {
  return (
    <section className="cx-result-summary" data-summary="">
      <div className="cx-result-focus">
        <p className="cx-result-focus-number">{numero}</p>
        <p className="cx-result-focus-label">{rotulo}</p>
        {detalhe ? <p className="cx-result-meta">{detalhe}</p> : null}
      </div>
      {facts.length ? (
        <dl className="cx-result-facts">
          {facts.map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

async function monthFormat() {
  const f = new Intl.DateTimeFormat(await getLocale(), { month: "short", year: "2-digit", timeZone: "UTC" });
  return (m: string) => f.format(new Date(`${m}-01T00:00:00Z`));
}

async function dateFormat() {
  const f = new Intl.DateTimeFormat(await getLocale(), { dateStyle: "medium", timeZone: "UTC" });
  return (d: string) => f.format(new Date(`${d}T00:00:00Z`));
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

function NumberHeader({ titulo, resumo, numero, rotulo }: { titulo: string | null; resumo: string; numero: string; rotulo: string }) {
  return (
    <section className="oml-card cx-reviews-header" data-summary="">
      <div className="oml-col cx-reviews-header-text">
        {titulo ? <h2 className="oml-h2">{titulo}</h2> : null}
        <p className="oml-s">{resumo}</p>
      </div>
      <div className="cx-reviews-header-number">
        <p className="oml-num oml-num-xl">{numero}</p>
        <p className="oml-s">{rotulo}</p>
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

function Card({ titulo, children, wide }: { titulo: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`oml-card cx-reviews-card${wide ? " cx-reviews-card--wide" : ""}`}>
      <h3 className="oml-h3">{titulo}</h3>
      {children}
    </section>
  );
}

export async function ReviewsResultView({ r }: { r: ReviewsResult }) {
  const t = await getTranslations("app.motores");
  const mes = await monthFormat();
  const rating = await ratingFormat();
  const n = r.coletadas;
  return (
    <div className="cx-result cx-reviews" data-result-kind="reviews">
      <NumberHeader
        titulo={r.nome}
        resumo={t("rSummary", { collected: n, total: r.total })}
        numero={r.nota === null ? String(n) : rating(r.nota)}
        rotulo={r.nota === null ? t("rRead") : t("avgRating")}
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
        <Card titulo={t("rStars")}>
          <Bars linhas={(["5", "4", "3", "2", "1"] as const).map((k) => ({ rotulo: `${k}★`, valor: r.porEstrela[k] }))} ruim={(i) => i >= 3} />
        </Card>
        {r.termos.length ? (
          <Card titulo={t("rTerms")}>
            <Bars linhas={r.termos.map((x) => ({ rotulo: x.termo, valor: x.n }))} />
          </Card>
        ) : null}
        {r.porMes.length ? (
          <Card titulo={t("rPerMonth")}>
            <Bars linhas={r.porMes.map((m) => ({ rotulo: mes(m.mes), valor: m.n }))} />
          </Card>
        ) : null}
        {r.porMes.length ? (
          <Card titulo={t("rAvgMonth")}>
            <Bars linhas={r.porMes.map((m) => ({ rotulo: mes(m.mes), valor: m.media, texto: rating(m.media) }))} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

export async function PostsResultView({ r }: { r: PostsResult }) {
  const t = await getTranslations("app.motores");
  const mes = await monthFormat();
  const shortDate = await dateFormat();
  const cardTexts: CardTexts = {
    noImage: t("pNoImage"),
    imageBroken: t("pImageBroken"),
    imageAlt: t.raw("pImageAlt") as string,
    open: t("pOpen"),
  };
  if (!r.total) {
    return (
      <div className="cx-result cx-reviews" data-result-kind="posts">
        <Header titulo={r.nome} resumo={t("pEmpty")} />
      </div>
    );
  }
  const latest = r.ultimas.find((u) => u.data)?.data ?? null;
  const withoutDate = r.diasSemPostar < 0;
  return (
    <div className="cx-result cx-reviews" data-result-kind="posts">
      {r.nome ? (
        <header className="cx-result-header">
          <h2>{r.nome}</h2>
        </header>
      ) : null}
      <div className="cx-reviews-focus-row">
        <section className="oml-card cx-reviews-focus" data-summary="">
          <p className="oml-num cx-reviews-number--large">{String(withoutDate ? r.total : r.diasSemPostar)}</p>
          <p className="oml-h3">{withoutDate ? t("pRead") : t("pFocus")}</p>
          <p className="oml-s">
            {[latest ? t("pLastOn", { date: shortDate(latest) }) : null, withoutDate ? null : t("pSummary", { total: r.total })].filter(Boolean).join(" · ")}
          </p>
        </section>
        <MapTiles
          facts={[
            r.intervaloMedioDias === null ? null : { label: t("pInterval"), value: t("days", { n: r.intervaloMedioDias }) },
            share(t, t("pWithImage"), r.withImage, r.total),
            share(t, t("pWithCta"), r.total - (r.ctas.find((c) => c.tipo === "none")?.n ?? 0), r.total),
          ]}
        />
      </div>
      <div className="oml-g2 cx-reviews-grid">
        <Card titulo={t("pPerMonth")}>
          <Bars linhas={r.porMes.map((m) => ({ rotulo: mes(m.mes), valor: m.n }))} />
        </Card>
        <Card titulo={t("pCtas")}>
          <Bars linhas={r.ctas.map((c) => ({ rotulo: c.tipo === "none" ? t("pNoCta") : c.tipo, valor: c.n }))} />
        </Card>
      </div>
      <Card titulo={t("pLatest")} wide>
        <ul className="cx-posts">
          {r.ultimas.map((u, n) => (
            <li key={n}>
              <PostCard p={u} data={u.data ? shortDate(u.data) : null} texts={cardTexts} />
            </li>
          ))}
        </ul>
      </Card>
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
        titulo={r.nome}
        resumo={r.nota === null || !r.estrelas ? summary : `${summary} · ${t("hSummary", { n: integer(r.avaliacoes ?? 0) })}`}
        numero={r.nota === null ? integer(r.avaliacoes ?? 0) : rating(r.nota)}
        rotulo={r.nota === null ? t("hReviews") : t("avgRating")}
      />
      <MapTiles
        facts={r.otherSites.map((o) => (o.nota === null ? null : { label: o.site, value: rating(o.nota), note: o.votes ? t("hVotes", { n: integer(o.votes) }) : null }))}
      />
      <div className="oml-g2 cx-reviews-grid">
        <Card titulo={t("hDist")}>
          <Bars linhas={[...r.distribution].reverse().map((d) => ({ rotulo: `${d.estrelas}★`, valor: d.parte }))} ruim={(i) => i >= 3} />
        </Card>
        <Card titulo={t("hAspects")}>
          {r.aspects.length ? (
            <Bars
              linhas={r.aspects.map((a) => ({
                rotulo: a.titulo,
                valor: pct(a.positivas, a.total),
                texto: t("hAspectLine", { pct: pct(a.positivas, a.total), neg: a.negativas }),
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

export async function CategoriesResultView({ r }: { r: CategoriesResult }) {
  const t = await getTranslations("app.motores");
  const title = r.perfil ? t("cProfile", { total: r.total, keyword: r.palavra ?? "" }) : t("cWord", { total: r.total, keyword: r.palavra ?? "" });
  return (
    <div className="oml-card cx-result" data-result-kind="categories">
      <Header titulo={r.perfil?.nome ?? null} resumo={title} />
      {r.perfil ? (
        <Summary
          numero={String(r.faltam.length)}
          rotulo={t("cFocus")}
          detalhe={r.faltam.length ? null : t("cNoneMissing")}
          facts={[
            [t("cMainLabel"), r.perfil.principal ?? t("none")],
            [t("cExtraLabel"), String(r.perfil.extras.length)],
          ]}
        />
      ) : null}
      {r.perfil ? (
        <div className="cx-result-blocks">
          <Block titulo={t("cYours")}>
            <ul className="cx-result-chips">
              {r.perfil.principal ? (
                <li>
                  {r.perfil.principal}
                  <b>{t("cMain")}</b>
                </li>
              ) : null}
              {r.perfil.extras.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Block>
          <Block titulo={t("cMissing")}>
            {r.faltam.length ? (
              <ul className="cx-result-chips cx-result-chips--missing">
                {r.faltam.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : (
              <p className="cx-result-meta">{t("cNoneMissing")}</p>
            )}
          </Block>
        </div>
      ) : null}
      <div className="cx-result-blocks">
        <Block titulo={t("cCount")} wide>
          <Bars linhas={r.counts.map((c) => ({ rotulo: c.categoria, valor: c.total, texto: `${c.total} (${c.principal} ${t("cMain")})` }))} />
        </Block>
        <Block titulo={t("cCompetitors")} wide>
          <ol className="cx-result-list cx-result-list--two">
            {r.concorrentes.map((c) => (
              <li key={`${c.posicao}-${c.nome}`}>
                <span className="oml-pin">{c.posicao}</span>
                <span>
                  {c.nome}
                  <span className="cx-result-meta">{[c.categoria, c.nota !== null ? `${c.nota}★` : null].filter(Boolean).join(" · ")}</span>
                </span>
              </li>
            ))}
          </ol>
        </Block>
      </div>
    </div>
  );
}
