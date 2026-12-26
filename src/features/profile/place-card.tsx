"use client";

import { BadgeCheck, Globe, MapPin, Pencil, Phone, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Stars } from "@/features/home/charts";
import { STATE_ATTR } from "@/ui/state/state";

import type { Board } from "./board";
import { isUnread } from "./board-reading";

const CONTACT_ICONS = { endereco: MapPin, telefone: Phone, site: Globe } satisfies Partial<Record<keyof Board["fields"], LucideIcon>>;

function EditIcon({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" className="bp-pencil" aria-label={label} title={label} onClick={disabled ? undefined : onClick} aria-disabled={disabled}>
      <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

const hostOf = (site: string) => site.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");

function Rating({ value, total }: { value: number; total: number }) {
  const t = useTranslations("app.profile");
  const home = useTranslations("app.home");
  const stars = value.toLocaleString(useLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <>
      <strong>{stars}</strong>
      <Stars rating={value} aria={home("stars", { rating: stars })} />
      <span>{t("reviewsCount", { n: total })}</span>
    </>
  );
}

export function PlaceCard({ board, cover, edits, children }: { board: Board; cover: string | null; edits: { contact: () => void; address: () => void; pending: boolean } | null; children: ReactNode }) {
  const t = useTranslations("app.profile");
  const { endereco: address, telefone: phone, site, reivindicado: claimed } = board.fields;
  const place = address.value && ("areas" in address.value ? t("servesAreas", { areas: address.value.areas.join(", ") }) : address.value.address);

  const row = (id: keyof typeof CONTACT_ICONS, label: string, value: string | null, edit: (() => void) | undefined) => {
    const Icon = CONTACT_ICONS[id];
    const field = board.fields[id];
    return (
      <div className="bp-fact" data-state={STATE_ATTR[field.state]}>
        <dt>
          <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
          <span className="cx-only-reader">{label}</span>
        </dt>
        <dd>{value ?? t(isUnread(field) ? "notRead" : "missingField", { field: label })}</dd>
        {edit && edits ? <EditIcon label={t("editField", { field: label })} onClick={edit} disabled={edits.pending} /> : null}
      </div>
    );
  };

  return (
    <article className="bp-place" aria-labelledby="bp-name">
      {cover ? <img className="bp-cover" src={cover} alt="" width={400} height={132} referrerPolicy="no-referrer" /> : null}
      <div className="bp-place-body">
        <div className="bp-name-line">
          <h2 id="bp-name" className="bp-name">
            {board.name}
          </h2>
          {edits ? <EditIcon label={t("editField", { field: t("rowName") })} onClick={edits.contact} disabled={edits.pending} /> : null}
        </div>
        <p className="bp-rating">
          {board.rating && board.rating.value > 0 ? <Rating {...board.rating} /> : <span>{t("noRating")}</span>}
          {claimed.value ? (
            <span className="bp-claimed">
              <BadgeCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              {t("rowClaimed")}
            </span>
          ) : null}
        </p>
        {[address, phone, site].every(isUnread) ? (
          <p className="oml-p bp-nothing">{t("notReadYet")}</p>
        ) : (
          <dl className="bp-facts">
            {row("endereco", t("rowAddress"), place, edits?.address)}
            {row("telefone", t("rowPhone"), phone.value, edits?.contact)}
            {row("site", t("rowSite"), site.value && hostOf(site.value), edits?.contact)}
          </dl>
        )}
        {children}
      </div>
    </article>
  );
}
