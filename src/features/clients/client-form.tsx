"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import type { ClientFormResult } from "./actions";
import { CLIENTS_CHANGED } from "./events";

type Profile = { id: string; name: string; city: string | null };

function Send({ label, primary }: { label: string; primary: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={primary ? "oml-btn" : "oml-btn2 oml-sm"} disabled={pending} aria-busy={pending}>
      {label}
    </button>
  );
}

export function ClientForm({
  action,
  profiles,
  client,
}: {
  action: (state: ClientFormResult | null, form: FormData) => Promise<ClientFormResult>;
  profiles: Profile[];
  client?: { id: string; name: string; locations: string[] };
}) {
  const t = useTranslations("app.clients");
  const [result, send] = useActionState(action, null);
  const [search, setSearch] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const latest = useRef(result);
  const [hidden, setHidden] = useState<ClientFormResult | null>(null);
  useEffect(() => {
    latest.current = result;
    if (result?.ok && !client) form.current?.reset();
  }, [result, client]);
  useEffect(() => {
    if (client) return;
    const hide = () => setHidden(latest.current);
    window.addEventListener(CLIENTS_CHANGED, hide);
    return () => window.removeEventListener(CLIENTS_CHANGED, hide);
  }, [client]);
  const shown = result && result !== hidden ? result : null;
  const term = search.trim().toLowerCase();
  const visible = (p: Profile) => !term || `${p.name} ${p.city ?? ""}`.toLowerCase().includes(term);
  const prefix = client ? `cl-${client.id}` : "cl-new";

  return (
    <form ref={form} action={send} className="oml-col cl-form" data-clients={client ? "edit" : "create"}>
      {client ? <input type="hidden" name="id" value={client.id} /> : null}
      <label className="oml-lb">
        {t("name")}
        <input className="oml-in" name="name" required minLength={2} maxLength={80} defaultValue={client?.name ?? ""} placeholder={t("namePlaceholder")} />
      </label>
      <fieldset className="cl-locations">
        <legend className="oml-lb">{t("locations")}</legend>
        <span className="oml-hint">{t("locationsHint")}</span>
        {profiles.length > 8 ? (
          <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} aria-label={t("search")} />
        ) : null}
        <div className="cl-locations-list">
          {profiles.map((p) => (
            <label key={p.id} className="cl-location" hidden={!visible(p)} htmlFor={`${prefix}-${p.id}`}>
              <input id={`${prefix}-${p.id}`} type="checkbox" name="profiles" value={p.id} defaultChecked={client?.locations.includes(p.id) ?? false} />
              <span>{p.name}</span>
              {p.city ? <span className="oml-s cl-location-city">{p.city}</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="oml-row">
        <Send label={client ? t("save") : t("create")} primary={!client} />
      </div>
      {shown ? (
        <p className={`oml-s ${shown.ok ? "oml-ok" : "oml-bad"}`} role={shown.ok ? "status" : "alert"}>
          {shown.ok ? t(client ? "saved" : "createdClient") : t(`errors.${shown.code}`)}
        </p>
      ) : null}
    </form>
  );
}
