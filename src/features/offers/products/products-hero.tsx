"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { OfferItem } from "@/features/offers/model";
import { WriterOnly } from "@/ui/app/writer";

import { GooglePreview } from "./google-preview";
import { gapsOf, stepFor, type ProductsOverview } from "./overview";
import { ProductPhoto } from "./product-photo";
import type { ProductsState } from "./use-products";

const QUEUE_SHOWN = 4;
const BLANK = { name: "", description: "", price: "" };

type Props = { overview: ProductsOverview; products: ProductsState; businessName: string; locked: boolean };

export function ProductsHero({ overview, products, businessName, locked }: Props) {
  const t = useTranslations("app.ofertas.products");
  const [chosen, setChosen] = useState<string | null>(null);
  const { items, edit, openGuide } = products;
  const { total, published, queue } = overview;
  const shown = queue.find((item) => item.id === chosen) ?? queue[0] ?? items.at(-1) ?? null;
  const step = stepFor(shown);
  const facts = [
    [t("factPhoto"), overview.withPhoto],
    [t("factDescription"), overview.withDescription],
    [t("factPrice"), overview.withPrice],
  ] as const;

  function act() {
    if (!shown || step === "more") return edit(null);
    if (step === "publish") return openGuide(shown.id);
    edit(shown);
  }

  return (
    <section className="oml-hero shelf-hero" data-queue={queue.length > 1 ? "" : undefined} aria-labelledby="shelf-standing">
      <div className="oml-hero-panel">
        <p className="shelf-score">
          {published}
          {total ? <span>{t("scoreOf", { total })}</span> : null}
        </p>
        <h2 className="shelf-score-text" id="shelf-standing">
          {t("scoreText", { total })}
        </h2>
        {total ? (
          <dl className="shelf-facts">
            {facts.map(([label, n]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{t("ofTotal", { n, total })}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <WriterOnly>
          <div className="shelf-panel-end">
            <p className="shelf-why">{t(`why.${step}`, { name: shown?.name ?? "" })}</p>
            <button type="button" className="oml-btn" onClick={act} disabled={locked}>
              {t(`step.${step}`)}
            </button>
          </div>
        </WriterOnly>
      </div>
      <div className="shelf-stage">
        <p className="shelf-stage-title">{t("stage")}</p>
        <GooglePreview product={shown ?? BLANK} businessName={businessName} blank={!shown} />
      </div>
      {queue.length > 1 ? <Queue queue={queue} shown={shown} choose={setChosen} /> : null}
    </section>
  );
}

function Queue({ queue, shown, choose }: { queue: OfferItem[]; shown: OfferItem | null; choose: (id: string) => void }) {
  const t = useTranslations("app.ofertas.products");
  return (
    <div className="shelf-queue">
      <p className="shelf-stage-title">{t("queueTitle", { n: queue.length })}</p>
      <ul>
        {queue.slice(0, QUEUE_SHOWN).map((item) => {
          const gap = gapsOf(item)[0];
          return (
            <li key={item.id}>
              <button type="button" className="shelf-queue-item" aria-pressed={item.id === shown?.id} onClick={() => choose(item.id)}>
                <span className="shelf-thumb">
                  <ProductPhoto photo={item.photo} icon={20} />
                </span>
                <span className="shelf-queue-text">
                  <strong>{item.name}</strong>
                  <small data-ready={gap ? undefined : ""}>{t(gap ? `gap.${gap}` : "state.ready")}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {queue.length > QUEUE_SHOWN ? <p className="shelf-queue-more">{t("queueMore", { n: queue.length - QUEUE_SHOWN })}</p> : null}
    </div>
  );
}
