"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { createClientAction, updateClientAction, type ClientFormResult } from "./actions";
import type { EditedClient, ProfileOption } from "./client-dialog";
import { useAnswer } from "@/ui/state/use-work";

const SEARCH_FROM = 8;

export function ClientForm({ profiles, client, onDone }: { profiles: ProfileOption[]; client?: EditedClient; onDone: () => void }) {
  const t = useTranslations("app.clients");
  const [search, setSearch] = useState("");
  const [name, setName] = useState(client?.name ?? "");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(client?.locations));
  const [result, send, pending] = useAnswer(async (previous: ClientFormResult | null, form: FormData) => {
    const saved = await (client ? updateClientAction : createClientAction)(previous, form);
    if (saved.ok) {
      toast.success(t(client ? "saved" : "createdClient"));
      onDone();
    }
    return saved;
  }, null);

  const term = search.trim().toLowerCase();
  const visible = ({ name: location, city }: ProfileOption) => !term || `${location} ${city ?? ""}`.toLowerCase().includes(term);
  const toggle = (id: string) =>
    setChosen((before) => {
      const after = new Set(before);
      if (!after.delete(id)) after.add(id);
      return after;
    });

  return (
    <form action={send} className="oml-form" data-clients={client ? "edit" : "create"}>
      {client ? <input type="hidden" name="id" value={client.id} /> : null}
      <label className="oml-lb">
        {t("name")}
        <input className="oml-in" name="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder={t("namePlaceholder")} />
      </label>
      <fieldset className="cl-locations">
        <legend className="oml-lb">{t("locations")}</legend>
        <span className="oml-hint">{t("locationsHint")}</span>
        {profiles.length > SEARCH_FROM ? (
          <input className="oml-in" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("search")} aria-label={t("search")} />
        ) : null}
        <div className="cl-locations-list">
          {profiles.map((profile) => (
            <label key={profile.id} className="cl-location" hidden={!visible(profile)}>
              <input type="checkbox" name="profiles" value={profile.id} checked={chosen.has(profile.id)} onChange={() => toggle(profile.id)} />
              <span>{profile.name}</span>
              {profile.city ? <span className="oml-s cl-location-city">{profile.city}</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
      {result && !result.ok ? (
        <p className="oml-s oml-bad" role="alert">
          {t(`errors.${result.code}`)}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending}>
          {t(client ? "save" : "create")}
        </button>
      </div>
    </form>
  );
}
