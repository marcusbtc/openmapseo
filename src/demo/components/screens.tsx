import Link from "@/features/site/local-link";
import { getTranslations } from "next-intl/server";

import { NumberValue } from "@/demo/components/number";
import { Check } from "@/demo/components/pieces";
import { SAMPLE_GRID_DATA, sampleGridStats } from "@/demo/grid";
import { HEALTH_ITEMS, SAMPLE_HEALTH_SCORE, healthCount } from "@/demo/health";
import { Pins } from "@/features/site/pins";
import { MONTHLY_PLANS } from "@/features/billing/offer";
import { listPrice } from "@/features/gbp/prices";
import { gridListCost } from "@/features/grid/model";

export const SCREENS = ["profile", "health", "grid", "reviews", "posts", "keywords", "categories", "pre-analysis", "extension"] as const;

export type ScreenId = (typeof SCREENS)[number];

type ScreenData = { valor: number; decimals?: number; valores?: Record<string, number>; linhas: readonly string[]; numero?: boolean };

function screenData(): Record<ScreenId, ScreenData> {
  return {
    profile: {
      valor: MONTHLY_PLANS[0].credits,
      valores: { credits: listPrice("conectar") },
      linhas: ["placeId", "categoria", "reivindicado", "nota"],
    },
    health: { valor: SAMPLE_HEALTH_SCORE, linhas: HEALTH_ITEMS.map((item) => item.id) },
    grid: { valor: sampleGridStats().average, decimals: 1, valores: { credits: gridListCost("standard", 7 * 7) }, linhas: [] },
    reviews: { valor: 2, linhas: ["ana", "caio"] },
    posts: { valor: 3, linhas: ["segunda", "quarta", "sexta"] },
    keywords: {
      valor: 0,
      numero: false,
      linhas: ["paoFrances", "padaria", "perto", "cafeteria"],
    },
    categories: { valor: 31, valores: { credits: listPrice("categoriasPalavra") }, linhas: ["padaria", "cafeteria", "mercearia"] },
    "pre-analysis": {
      valor: listPrice("preAnaliseCompleta"),
      valores: { quick: listPrice("preAnaliseRapida"), full: listPrice("preAnaliseCompleta") },
      linhas: ["rapida", "completa"],
    },
    extension: { valor: 3, linhas: [] },
  };
}

export async function Screen({ id }: { id: ScreenId }) {
  const t = await getTranslations(`screens.${id}`);
  const nav = await getTranslations("nav");
  const popup = await getTranslations("popup");
  const home = await getTranslations("site.home");
  const { valor, decimals = 0, valores, linhas, numero = true } = screenData()[id];
  const count = id === "health" ? healthCount() : null;
  const bodyValues = count ? { ...valores, ...count } : valores;
  const openItems = new Set<string>(id === "health" ? HEALTH_ITEMS.filter((item) => item.open).map((item) => item.id) : []);
  return (
    <article className="screen">
      <Link className="back" href="/demo">
        {nav("demo")}
      </Link>
      <p className="kicker">{t("section")}</p>
      <h1>{t("title")}</h1>
      <p className="sub">{bodyValues ? t("body", bodyValues) : t("body")}</p>
      {numero ? (
        <div className="numbers">
          <article className="screen-card">
            <p className="label">{t("metric")}</p>
            <NumberValue valor={valor} decimals={decimals} />
          </article>
        </div>
      ) : null}
      {linhas.length > 0 ? (
        <div className="list">
          {linhas.map((row) => (
            <Row
              key={row}
              open={openItems.has(row)}
              titulo={t(`rows.${row}.title`, valores)}
              texto={t(`rows.${row}.text`, valores)}
            />
          ))}
        </div>
      ) : null}
      {id === "grid" ? (
        <div className="map">
          <Pins grade={SAMPLE_GRID_DATA} voce={home("panel.you")} rotulo={t("label")} />
        </div>
      ) : null}
      {id === "extension" ? (
        <aside className="popup">
          <p className="label">{popup("brand")}</p>
          <strong>{popup("place")}</strong>
          <p className="sub">{popup("status", { health: SAMPLE_HEALTH_SCORE, rank: valor })}</p>
        </aside>
      ) : null}
    </article>
  );
}

function Row({ titulo, texto, open: aberto = false }: { titulo: string; texto: string; open?: boolean }) {
  return (
    <article className="line">
      <h3>
        <Check open={aberto} />
        {titulo}
      </h3>
      <p>{texto}</p>
    </article>
  );
}
