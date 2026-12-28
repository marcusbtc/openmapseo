"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { filter, type OfferItem } from "@/features/offers/model";
import { useCanWrite } from "@/ui/app/writer";

import { gapsOf, stateOf, type ProductFilter, type ProductsOverview } from "./overview";
import { ProductPhoto } from "./product-photo";
import type { ProductsState } from "./use-products";

const PAGE = 24;
const SEARCH_FROM = 6;
const TONE = { published: "ok", ready: undefined, incomplete: "warn" } as const;

export function ProductCards({ overview, products, locked }: { overview: ProductsOverview; products: ProductsState; locked: boolean }) {
  const t = useTranslations("app.ofertas.products");
  const canWrite = useCanWrite();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<ProductFilter>("all");
  const [everything, setEverything] = useState(false);
  const counts: Record<ProductFilter, number> = { all: overview.total, incomplete: overview.incomplete, ready: overview.ready, published: overview.published };
  const views = (["all", "incomplete", "ready", "published"] as const).filter((id) => id === "all" || counts[id]);
  const current = views.includes(view) ? view : "all";
  const found = filter(products.items, search).filter((item) => current === "all" || stateOf(item) === current);
  const visible = everything ? found : found.slice(0, PAGE);

  return (
    <section className="shelf-list" aria-label={t("title")}>
      <div className="shelf-tools">
        {views.length > 2 ? (
          <div className="oml-seg" role="group" aria-label={t("filterLabel")}>
            {views.map((id) => (
              <button key={id} type="button" aria-pressed={id === current} onClick={() => setView(id)}>
                {t(`filter.${id}`, { n: counts[id] })}
              </button>
            ))}
          </div>
        ) : (
          <h2 className="oml-h2">{t("count", { n: overview.total })}</h2>
        )}
        {overview.total >= SEARCH_FROM ? <input className="oml-in shelf-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("search")} aria-label={t("search")} /> : null}
      </div>
      {found.length ? (
        <ul className="shelf-cards">
          {visible.map((item) => (
            <ProductCard key={item.id} item={item} products={products} locked={locked} />
          ))}
          {canWrite && current === "all" && !search && visible.length === found.length ? (
            <li>
              <button type="button" className="shelf-add" onClick={() => products.edit(null)} disabled={locked}>
                <Plus size={20} aria-hidden="true" />
                {t("add")}
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="oml-p">{t("noResults")}</p>
      )}
      {visible.length < found.length ? (
        <button type="button" className="oml-btn2 shelf-more" onClick={() => setEverything(true)}>
          {t("showAll", { n: found.length })}
        </button>
      ) : null}
    </section>
  );
}

function ProductCard({ item, products, locked }: { item: OfferItem; products: ProductsState; locked: boolean }) {
  const t = useTranslations("app.ofertas.products");
  const common = useTranslations("app.ofertas");
  const canWrite = useCanWrite();
  const state = stateOf(item);
  const gap = gapsOf(item)[0];
  const label = state === "incomplete" && gap ? t(`gap.${gap}`) : t(`state.${state}`);
  return (
    <li className="shelf-card" data-state={state}>
      <div className="shelf-card-photo">
        <ProductPhoto photo={item.photo} icon={24} />
        {item.photo || !canWrite ? null : <span>{t("photoAdd")}</span>}
      </div>
      <div className="shelf-card-body">
        <div className="shelf-card-line">
          <h3 className="shelf-card-name">
            <button type="button" className="shelf-card-open" aria-haspopup="dialog" aria-label={common("editLabel", { name: item.name })} onClick={() => products.edit(item)} disabled={locked || !canWrite}>
              {item.name}
            </button>
          </h3>
          <span className="shelf-card-price" data-empty={item.price ? undefined : ""}>
            {item.price || common("noPrice")}
          </span>
        </div>
        <p className="shelf-card-about">{item.description || common("noDescription")}</p>
        <div className="shelf-card-end">
          <span className="oml-chip" data-tone={TONE[state]}>
            {label}
          </span>
          {state === "incomplete" || !canWrite ? null : (
            <button type="button" className="oml-btn3 oml-sm shelf-card-act" aria-haspopup="dialog" aria-label={`${t(state === "published" ? "openCopy" : "openGuide")}: ${item.name}`} onClick={() => products.openGuide(item.id)} disabled={locked}>
              {t(state === "published" ? "openCopy" : "openGuide")}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
