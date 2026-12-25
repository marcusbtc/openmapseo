"use client";

import { useLocale, useTranslations } from "next-intl";

import { Stars } from "@/features/home/charts";
import type { OfferItem } from "@/features/offers/model";

import type { Rating } from "./hero";

const ROWS_SHOWN = 6;
const GHOST_ROWS = ["58%", "42%", "50%", "64%", "46%", "54%"];

export function ListingPreview({ businessName, rating, items, live }: { businessName: string; rating: Rating | null; items: readonly OfferItem[]; live: boolean }) {
  const ts = useTranslations("app.ofertas.services");
  const home = useTranslations("app.home");
  const locale = useLocale();
  const rest = items.length - ROWS_SHOWN;
  const stars = rating?.value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "";
  return (
    <section className="sv-listing" aria-labelledby="sv-listing">
      <div className="sv-listing-head">
        <p className="sv-listing-name">{businessName}</p>
        {rating ? (
          <p className="sv-listing-rating">
            <strong>{stars}</strong>
            <Stars rating={rating.value} aria={home("stars", { rating: stars })} />
            <span>({rating.total.toLocaleString(locale)})</span>
          </p>
        ) : null}
      </div>
      <div className="sv-tabs">
        <span aria-hidden="true">{ts("tabOverview")}</span>
        <h3 id="sv-listing">{ts("title")}</h3>
        <span aria-hidden="true">{ts("tabReviews")}</span>
      </div>
      {items.length ? (
        <ul className="sv-rows">
          {items.slice(0, ROWS_SHOWN).map((item) => (
            <li key={item.id}>
              <strong>{item.name}</strong>
              {item.description ? <span>{item.description}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="sv-ghost-rows" aria-hidden="true">
          {GHOST_ROWS.map((width) => (
            <span key={width}>
              <i style={{ width }} />
              <i />
            </span>
          ))}
        </div>
      )}
      <p className="sv-listing-foot">
        {rest > 0 ? <strong>{ts("more", { n: rest })}</strong> : null}
        <span>{ts(items.length ? (live ? "previewLive" : "previewLater") : "previewWaiting")}</span>
      </p>
    </section>
  );
}
