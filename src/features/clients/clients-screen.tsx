import { getLocale, getTranslations } from "next-intl/server";

import { db } from "@/platform/db/db";
import { publicUrl } from "@/platform/config";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import { ClientCard } from "./client-card";
import { ClientDialog } from "./client-dialog";
import { panelLink } from "./links";
import { PinPreview, SAMPLE_PINS } from "./pin-preview";
import { clientCards } from "./store";

export async function ClientsScreen({ accountId }: { accountId: string }) {
  const [t, locale, cards, profiles, base] = await Promise.all([
    getTranslations("app.clients"),
    getLocale(),
    clientCards(accountId),
    db.googleProfile.findMany({ where: { accountId, active: true }, orderBy: { name: "asc" }, take: 5000, select: { id: true, name: true, city: true } }),
    publicUrl(),
  ]);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        {profiles.length && cards.length ? <ClientDialog profiles={profiles} /> : null}
      </PageHeader>

      {profiles.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("noProfiles")}</p>
          <Link className="oml-btn" href="/app/connections/businesses">
            {t("addLocations")}
          </Link>
        </section>
      ) : cards.length === 0 ? (
        <section className="oml-card oml-flush cl-start">
          <div className="cl-start-text">
            <h2 className="oml-h1">{t("emptyTitle")}</h2>
            <p className="oml-p">{t("emptyBody")}</p>
            <ClientDialog profiles={profiles} />
          </div>
          <div className="cl-start-map">
            <PinPreview pins={SAMPLE_PINS} />
          </div>
        </section>
      ) : (
        <>
          <ul className="cl-cards" aria-label={t("listLabel")}>
            {cards.map((card) => (
              <ClientCard key={card.client.id} card={card} url={card.client.token ? panelLink(base, card.client.token) : null} profiles={profiles} t={t} locale={locale} />
            ))}
          </ul>
          <p className="oml-s">{t("note")}</p>
        </>
      )}
    </div>
  );
}
