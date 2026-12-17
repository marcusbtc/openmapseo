import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { getLocale, getTranslations } from "next-intl/server";

import { Check, Sample, Eyebrow } from "@/demo/components/pieces";
import { SCREENS } from "@/demo/components/screens";
import { SAMPLE_GRID_DATA, sampleGridStats } from "@/demo/grid";
import { HEALTH_ITEMS, SAMPLE_HEALTH_SCORE, healthCount, screenTitle } from "@/demo/health";
import { entryPrice } from "@/features/billing/fee-text";
import { Pins } from "@/features/site/pins";
import { DiscountNote, GridDiscountNote } from "@/features/billing/discount-note";
import { withRegular } from "@/features/billing/discount-texts";
import { listPrice, regularPrice, type PriceItem } from "@/features/gbp/prices";
import { OfferCards } from "@/features/site/offer-cards";
import { gridListCost, levelRate } from "@/features/grid/model";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";

const REVIEWS_PER_MONTH = [
  { mes: "jun", valor: 18 },
  { mes: "jul", valor: 22 },
  { mes: "aug", valor: 15 },
  { mes: "sep", valor: 31 },
  { mes: "oct", valor: 27 },
  { mes: "nov", valor: 40 },
] as const;

const QUESTIONS = ["mine", "card", "who"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  const demo = await getTranslations("demo");
  const url = localizedCanonical("/demo", await getLocale());
  const title = screenTitle(t("demo"));
  return {
    title: { absolute: title },
    description: demo("lede"),
    alternates: { canonical: url, languages: languagesOf("/demo") },
    openGraph: pageOpenGraph("/demo", await getLocale(), { title, description: demo("lede") }),
  };
}

export default async function DemoPage() {
  const t = await getTranslations();
  const p = await getTranslations("demo.page");
  const locale = await getLocale();
  const count = healthCount();
  const stats = sampleGridStats();
  const from = await entryPrice();
  const peakMonth = Math.max(...REVIEWS_PER_MONTH.map((item) => item.valor));
  const fullGrid = gridListCost("standard", 7 * 7);
  const discountText = (await getTranslations("discount")) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const costCell = (item: PriceItem) => withRegular(discountText, String(listPrice(item)), listPrice(item), regularPrice(item));
  const readings = [
    { id: "read", creditos: listPrice("conectar") },
    { id: "quick", creditos: listPrice("preAnaliseRapida") },
    { id: "full", creditos: listPrice("preAnaliseCompleta") },
  ] as const;
  const costs = [
    { id: "read", creditos: costCell("conectar") },
    { id: "quick", creditos: costCell("preAnaliseRapida") },
    { id: "full", creditos: costCell("preAnaliseCompleta") },
    { id: "categories", creditos: costCell("categoriasPalavra") },
    { id: "grid", creditos: p("costs.gridCredits", levelRate("standard")) },
    { id: "reviews", creditos: costCell("avaliacoesPor100") },
    { id: "draft", creditos: costCell("rascunhoIaNossa") },
    { id: "health", creditos: costCell("saude") },
    { id: "posts", creditos: costCell("posts") },
  ];
  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <Eyebrow>{t("demo.kicker")}</Eyebrow>
            <h1 className="h1">{t("demo.title")}</h1>
            <p className="p">{t("demo.lede")}</p>
            <div className="row">
              <Link className="btn" href={`/demo/${SCREENS[0]}`}>
                {p("tour")}
              </Link>
              <Link className="btn2" href="/signup">
                {p("account")}
              </Link>
            </div>
          </div>
          <Sample
            rotulo={t("ceu.exemploRotulo")}
            command={t("ceu.exemploComando")}
            bloco={t("ceu.exemploBloco", { quick: listPrice("preAnaliseRapida"), points: stats.points, average: stats.average.toLocaleString(locale), health: SAMPLE_HEALTH_SCORE })}
            nota={t("ceu.exemploNota")}
          />
        </div>
      </section>

      <section className="g3" aria-label={p("numbersLabel")}>
        {(["reviews", "noReply", "categories"] as const).map((id, index) => (
          <div key={id} className="tile">
            <span className="num">{[350, 72, 4][index].toLocaleString(locale)}</span>
            <span className="s">{p(`numbers.${id}`)}</span>
          </div>
        ))}
      </section>

      <section className="col">
        <h2 className="h2">{p("screensTitle", { count: SCREENS.length })}</h2>
        <nav className="demo-screens" aria-label={p("screensTitle", { count: SCREENS.length })}>
          {SCREENS.map((screen) => (
            <Link key={screen} className="card demo-screen" href={`/demo/${screen}`}>
              <span className="h4">{t(`screens.${screen}.section`)}</span>
              <span className="s">{p(`cards.${screen}`)}</span>
            </Link>
          ))}
        </nav>
      </section>

      <section className="col">
        <h2 className="h2">{p("readsTitle")}</h2>
        <div className="g3">
          {readings.map((reading) => (
            <div key={reading.id} className="card">
              <span className="m s">{t("site.pricing.credits", { n: reading.creditos })}</span>
              <span className="h3">{p(`reads.${reading.id}`)}</span>
              <p className="p">{p(`reads.${reading.id}Text`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="g2">
        <div className="card">
          <h3 className="h3">{p("perMonth")}</h3>
          <div className="bars" role="img" aria-label={p("perMonth")}>
            {REVIEWS_PER_MONTH.map((item) => (
              <div key={item.mes} className="col">
                <span className="m s">{item.valor}</span>
                <div className="bar" style={{ height: `${Math.round((item.valor / peakMonth) * 100)}%` }} />
                <span className="s">{p(`months.${item.mes}`)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="row sp">
            <h3 className="h3">{t("screens.health.section")}</h3>
            <span className="s">{p("healthCount", { pass: count.pass, open: count.open })}</span>
          </div>
          <div>
            {HEALTH_ITEMS.map((item) => (
              <div key={item.id} className="li">
                <Check open={item.open} />
                <span>
                  {t(`screens.health.rows.${item.id}.title`)}
                  <span className="s">{` · ${t(`screens.health.rows.${item.id}.text`)}`}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="g2">
        <div className="card">
          <h3 className="h3">{p("rankTitle")}</h3>
          <div className="map">
            <Pins voce={t("site.home.panel.you")} rotulo={p("rankTitle")} grade={SAMPLE_GRID_DATA} />
          </div>
        </div>
        <div className="card">
          <h3 className="h3">{t("ceu.faq")}</h3>
          <div>
            {QUESTIONS.map((id) => (
              <details key={id} className="li">
                <summary>{p(`faq.${id}Q`)}</summary>
                <p className="p">{p(`faq.${id}A`, { from })}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="col">
        <div className="row sp">
          <h2 className="h2">{t("site.pricing.packsTitle")}</h2>
          <Link href="/pricing">{p("allPrices")}</Link>
        </div>
        <OfferCards highlight="" />
      </section>

      <section className="card">
        <h3 className="h3">{p("costsTitle")}</h3>
        <DiscountNote className="p" />
        <GridDiscountNote className="s" />
        <div className="table-scroll">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">{p("costs.function")}</th>
                <th scope="col">{p("costs.credits")}</th>
                <th scope="col">{p("costs.get")}</th>
              </tr>
            </thead>
            <tbody>
              {costs.map((row) => (
                <tr key={row.id}>
                  <td>{p(`costs.${row.id}`)}</td>
                  <td className="m">{row.creditos}</td>
                  <td className="s">{p(`costs.${row.id}Get`, { grid: fullGrid })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
