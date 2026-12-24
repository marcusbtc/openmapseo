import { Activity, Star } from "lucide-react";
import NextLink from "next/link";
import type { getTranslations } from "next-intl/server";

import { placeHref } from "./links";
import type { PanelLocation } from "./model";

type T = Awaited<ReturnType<typeof getTranslations<"app.clientPanel">>>;

export function PlacesList({ locations, open, t, lang }: { locations: readonly PanelLocation[]; open: string; t: T; lang: string }) {
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <section className="oml-card oml-compact" aria-labelledby="pn-places">
      <h2 id="pn-places" className="oml-h2">
        {t("places")}
      </h2>
      <ul className="pn-places">
        {locations.map(({ id, name, city, map, rating, health }) => (
          <li key={id} data-panel="location">
            <NextLink className="pn-place" href={placeHref(id)} aria-current={id === open ? "true" : undefined}>
              <span className="pn-place-name">
                <strong>{name}</strong>
                {city ? <span className="oml-s">{city}</span> : null}
              </span>
              {map ? (
                <span className="pn-share">
                  <strong>{map.percent}%</strong>
                  <span className="pn-share-bar" aria-hidden="true">
                    <i style={{ width: `${map.percent}%` }} />
                  </span>
                  <span className="oml-s pn-share-word">{t("placeMap", { keyword: map.keyword })}</span>
                </span>
              ) : (
                <span className="oml-s">{t("placeNoMap")}</span>
              )}
              <span className="pn-score">
                <Star size={14} strokeWidth={1.75} aria-hidden="true" />
                <span className="cx-only-reader">{t("rating")}</span> {rating === null ? "–" : one.format(rating)}
              </span>
              <span className="pn-score">
                <Activity size={14} strokeWidth={1.75} aria-hidden="true" />
                {t("health", { n: health ?? "–" })}
              </span>
            </NextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
