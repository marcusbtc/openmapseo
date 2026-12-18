import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { db } from "@/platform/db/db";
import { publicUrl } from "@/platform/config";
import { PageHeader } from "@/ui/app/page-header";

import { createClientAction, updateClientAction } from "./actions";
import { ClientForm } from "./client-form";
import { ClientLink } from "./client-link";
import { panelLink } from "./links";
import { listClients } from "./store";

export async function ClientsScreen({ accountId }: { accountId: string }) {
  const [t, clients, profiles, base] = await Promise.all([
    getTranslations("app.clients"),
    listClients(accountId),
    db.googleProfile.findMany({ where: { accountId, active: true }, orderBy: { name: "asc" }, take: 5000, select: { id: true, name: true, city: true } }),
    publicUrl(),
  ]);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />

      {profiles.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("noProfiles")}</p>
          <Link className="oml-btn" href="/app/connections/businesses">
            {t("addLocations")}
          </Link>
        </section>
      ) : (
        <section className="oml-card" aria-labelledby="cl-new">
          <h2 id="cl-new" className="oml-h3">
            {t("newTitle")}
          </h2>
          <ClientForm action={createClientAction} profiles={profiles} />
        </section>
      )}

      {clients.length === 0 ? (
        profiles.length ? <p className="oml-s">{t("empty")}</p> : null
      ) : (
        <section className="oml-col cl-list" aria-label={t("listLabel")}>
          {clients.map((c) => (
            <article key={c.id} className="oml-card cl-client" data-clients="client">
              <div className="oml-row oml-sp">
                <h2 className="oml-h3">{c.name}</h2>
                <span className="oml-tag">{t("count", { n: c.locations.length })}</span>
              </div>
              <p className="oml-s">{c.locations.map((l) => (l.city ? `${l.name} (${l.city})` : l.name)).join(", ") || t("noLocations")}</p>
              <ClientLink clientId={c.id} initialUrl={c.token ? panelLink(base, c.token) : null} />
              <details className="oml-fold">
                <summary>{t("edit")}</summary>
                <ClientForm action={updateClientAction} profiles={profiles} client={{ id: c.id, name: c.name, locations: c.locations.map((l) => l.id) }} />
              </details>
            </article>
          ))}
        </section>
      )}
      <p className="oml-s">{t("note")}</p>
    </div>
  );
}
