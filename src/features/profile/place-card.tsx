"use client";

import { BadgeCheck, Globe, MapPin, Pencil, Phone, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { IdItem } from "@/features/health/health";
import { Stars } from "@/features/home/charts";
import { STATE_ATTR } from "@/ui/state/state";

import type { Board } from "./board";

export type PlaceEdits = { contact: () => void; address: () => void; pending: boolean };

const CONTACT_ICONS: Record<"endereco" | "telefone" | "site", LucideIcon> = { endereco: MapPin, telefone: Phone, site: Globe };

export function EditIcon({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" className="bp-pencil" aria-label={label} title={label} onClick={disabled ? undefined : onClick} aria-disabled={disabled}>
      <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

const hostOf = (site: string) => site.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");

export function PlaceCard({ board, cover, edits, children }: { board: Board; cover: string | null; edits: PlaceEdits | null; children: ReactNode }) {
  const t = useTranslations("app.profile");
  const home = useTranslations("app.home");
  const locale = useLocale();
  const stars = board.rating?.value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "";
  const areas = board.areas.length ? t("servesAreas", { areas: board.areas.join(", ") }) : null;

  const unread = (["endereco", "telefone", "site"] as const).every((id) => board.states[id] === "desconhecido");

  const row = (id: Extract<IdItem, "endereco" | "telefone" | "site">, label: string, value: string | null, edit: (() => void) | undefined) => {
    const Icon = CONTACT_ICONS[id];
    const state = board.states[id];
    return (
      <div className="bp-fact" data-state={STATE_ATTR[state]}>
        <dt>
          <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
          <span className="cx-only-reader">{label}</span>
        </dt>
        <dd>{value ?? t(state === "desconhecido" ? "notRead" : "missingField", { field: label })}</dd>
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
          {board.rating && board.rating.value > 0 ? (
            <>
              <strong>{stars}</strong>
              <Stars nota={board.rating.value} aria={home("stars", { rating: stars })} />
              <span>{t("reviewsCount", { n: board.rating.total })}</span>
            </>
          ) : (
            <span>{t("noRating")}</span>
          )}
          {board.claimed ? (
            <span className="bp-claimed">
              <BadgeCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              {t("rowClaimed")}
            </span>
          ) : null}
        </p>
        {unread ? (
          <p className="oml-p bp-nothing">{t("notReadYet")}</p>
        ) : (
          <dl className="bp-facts">
            {row("endereco", t("rowAddress"), board.address ?? areas, edits?.address)}
            {row("telefone", t("rowPhone"), board.phone, edits?.contact)}
            {row("site", t("rowSite"), board.site ? hostOf(board.site) : null, edits?.contact)}
          </dl>
        )}
        {children}
      </div>
    </article>
  );
}
