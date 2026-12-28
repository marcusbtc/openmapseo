"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { addressWith } from "@/ui/app/business-address";
import Link from "@/ui/app/link";

import { isStarted } from "./model";
import type { BrandedProfile } from "./store";

const FIRST_SHOWN = 8;

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]!.toUpperCase()).join("");
}

function ClientCard({ profile }: { profile: BrandedProfile }) {
  const t = useTranslations("app.brand.clients");
  const { brand } = profile;
  const started = isStarted(brand);
  return (
    <li>
      <Link className="br-client" href={addressWith("/app/brand/profile", {}, profile.id)} data-started={started || undefined}>
        <span className="br-client-face" style={brand?.color && !brand.logoUrl ? { background: `color-mix(in srgb, ${brand.color} 14%, var(--color-ghost))` } : undefined}>
          {brand?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- stored upload
            <img src={brand.logoUrl} alt="" loading="lazy" />
          ) : started ? (
            <span aria-hidden="true">{initials(profile.name)}</span>
          ) : (
            <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
          )}
        </span>
        <span className="br-client-name">
          {started ? null : <span className="cx-only-reader">{t("add")}: </span>}
          {profile.name}
        </span>
      </Link>
    </li>
  );
}

export function ClientBrands({ profiles }: { profiles: BrandedProfile[] }) {
  const t = useTranslations("app.brand.clients");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const started = profiles.filter((profile) => isStarted(profile.brand));
  const ordered = [...started, ...profiles.filter((profile) => !isStarted(profile.brand))];
  const wanted = plain(query.trim());
  const matching = wanted ? ordered.filter((profile) => plain(`${profile.name} ${profile.city ?? ""}`).includes(wanted)) : ordered;
  const shown = all || wanted ? matching : matching.slice(0, FIRST_SHOWN);
  return (
    <section className="oml-card" aria-labelledby="client-brands" data-brand="clients">
      <div className="oml-row oml-sp">
        <h2 id="client-brands" className="oml-h2">{t("title")}</h2>
        {profiles.length > FIRST_SHOWN ? (
          <input className="oml-in br-search" type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(event) => setQuery(event.currentTarget.value)} />
        ) : null}
      </div>
      {shown.length ? (
        <ul className="br-clients">
          {shown.map((profile) => (
            <ClientCard key={profile.id} profile={profile} />
          ))}
        </ul>
      ) : (
        <p className="oml-p">{wanted ? t("noMatch") : t("none")}</p>
      )}
      {shown.length < matching.length ? (
        <div className="oml-row">
          <button type="button" className="oml-btn3" onClick={() => setAll(true)}>
            {t("showAll", { count: matching.length })}
          </button>
        </div>
      ) : null}
    </section>
  );
}
