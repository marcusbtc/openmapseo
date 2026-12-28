import { Activity, Star } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import { ClientDialog, type ProfileOption } from "./client-dialog";
import { ClientShare } from "./client-share";
import { PinPreview } from "./pin-preview";
import type { ClientCardData } from "./store";

type T = Awaited<ReturnType<typeof getTranslations<"app.clients">>>;

function placesOf({ locations }: ClientCardData["client"], t: T): string {
  if (!locations.length) return t("noLocations");
  const cities = [...new Set(locations.flatMap((location) => (location.city ? [location.city] : [])))];
  return [t("count", { n: locations.length }), cities.join(", ")].filter(Boolean).join(" · ");
}

export function ClientCard({ card, url, profiles, t, locale }: { card: ClientCardData; url: string | null; profiles: ProfileOption[]; t: T; locale: string }) {
  const { client, summary, map } = card;
  const rating = summary.rating?.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <li className="oml-card oml-flush cl-card" data-clients="client">
      <div className="cl-map">
        {map ? (
          <p className="cl-map-text">
            <strong>{map.readings[0].top3Percent}%</strong>
            <span>{t("mapSentence")}</span>
            <span className="cl-map-keyword">{map.keyword}</span>
          </p>
        ) : (
          <p className="cl-map-none">{t("mapNone")}</p>
        )}
        <PinPreview pins={map?.readings[0].pins ?? null} />
      </div>
      <div className="cl-body">
        <div className="cl-name">
          <h2 className="oml-h2">{client.name}</h2>
          <span className="oml-chip cl-chip" data-tone={url ? "ok" : undefined}>
            {t(url ? "linkOn" : "linkOff")}
          </span>
        </div>
        <p className="oml-s cl-places">{placesOf(client, t)}</p>
        <ul className="cl-scores">
          <li>
            <Star size={16} strokeWidth={1.75} aria-hidden="true" />
            {rating ? t("ratingOf", { rating, n: summary.reviews }) : t("noRating")}
          </li>
          <li>
            <Activity size={16} strokeWidth={1.75} aria-hidden="true" />
            {summary.health === null ? t("noHealth") : t("healthOf", { n: summary.health })}
          </li>
        </ul>
        <div className="cl-actions">
          <ClientShare clientId={client.id} url={url} />
          <ClientDialog profiles={profiles} client={{ id: client.id, name: client.name, shared: url !== null, locations: client.locations.map((location) => location.id) }} />
        </div>
      </div>
    </li>
  );
}
