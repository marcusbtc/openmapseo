"use client";

import { ArrowUpRight, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ITEM_ATTR } from "@/features/health/fixes";
import { MIN_PHOTOS, type IdItem } from "@/features/health/health";
import { ItemIcon } from "@/features/health/item-icon";
import { DAYS } from "@/platform/google-business/listing";
import type { ProfilePhoto } from "@/platform/google-business/media";
import { STATE_ATTR, type VisualState } from "@/ui/state/state";

import { weekOf, type Board } from "./board";

const PHOTOS_SHOWN = 5;
const CHIPS_SHOWN = 12;
const ALBUM = Array.from({ length: MIN_PHOTOS }, (_, index) => index);
const GOOGLE_PHOTOS = "https://business.google.com/";
const STATE_WORD: Record<VisualState, "partial" | "missing" | null> = { ok: null, parcial: "partial", falta: "missing", desconhecido: null };

export function BoardCard({ id, title, state, actions, children }: { id: IdItem; title: string; state: VisualState; actions?: ReactNode; children: ReactNode }) {
  const status = useTranslations("app.status");
  const word = STATE_WORD[state];
  return (
    <section className="oml-card bp-card" id={ITEM_ATTR[id]} aria-labelledby={`bp-${ITEM_ATTR[id]}`} data-state={STATE_ATTR[state]}>
      <div className="oml-row oml-sp bp-card-head">
        <h2 className="oml-h2 oml-section-title" id={`bp-${ITEM_ATTR[id]}`}>
          <span className="oml-section-icon" aria-hidden="true">
            <ItemIcon id={id} size={15} />
          </span>
          {title}
          {word ? (
            <span className="oml-chip" data-tone={state === "falta" ? "bad" : "warn"}>
              {status(word)}
            </span>
          ) : null}
        </h2>
        {actions ? <div className="oml-row bp-card-actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Hours({ board }: { board: Board }) {
  const t = useTranslations("app.profile");
  const listing = useTranslations("app.fichaGoogle");
  if (board.hours?.length) {
    return (
      <dl className="bp-week">
        {weekOf(board.hours, DAYS).map(({ day, bars, periods }) => (
          <div key={day} data-closed={periods.length ? undefined : ""}>
            <dt>{listing(`days.${day}`)}</dt>
            <dd className="bp-track" aria-hidden="true">
              {bars.map((bar) => (
                <i key={bar.start} style={{ left: `${bar.start}%`, width: `${bar.end - bar.start}%` }} />
              ))}
            </dd>
            <dd className="bp-times">
              {periods.length
                ? periods.map((period) => (
                    <span key={period.abre}>{period.abre === "00:00" && period.fecha === "24:00" ? listing("allDay") : `${period.abre} – ${period.fecha}`}</span>
                  ))
                : listing("closed")}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  if (!board.days) return <Nothing state={board.states.horario} />;
  return (
    <>
      <div className="bp-days" aria-hidden="true">
        {DAYS.map((day, index) => (
          <i key={day} data-on={index < (board.days ?? 0) ? "" : undefined} />
        ))}
      </div>
      <p className="oml-p">{t("hoursDays", { n: board.days })}</p>
    </>
  );
}

export function Nothing({ state }: { state: VisualState }) {
  const t = useTranslations("app.profile");
  return <p className="oml-p bp-nothing">{t(state === "desconhecido" ? "notReadYet" : "emptyOnGoogle")}</p>;
}

export function Chips({ values, state, checked = false }: { values: string[] | null; state: VisualState; checked?: boolean }) {
  if (!values?.length) return <Nothing state={state} />;
  const shown = values.slice(0, CHIPS_SHOWN);
  return (
    <ul className="profile-chips">
      {shown.map((value, index) => (
        <li key={`${index}-${value}`} className="oml-chip oml-chip-m profile-chip">
          {checked ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : null}
          {value}
        </li>
      ))}
      {values.length > shown.length ? <li className="oml-chip oml-chip-m profile-chip">+{values.length - shown.length}</li> : null}
    </ul>
  );
}

export function Photos({ board, photos }: { board: Board; photos: ProfilePhoto[] }) {
  const t = useTranslations("app.profile");
  if (board.photoCount === null) return <Nothing state={board.states.fotos} />;
  const shown = photos.slice(0, PHOTOS_SHOWN);
  return (
    <>
      {shown.length ? (
        <div className="bp-photos" data-count={shown.length}>
          {shown.map((photo) => (
            <img key={photo.name} src={photo.thumbnailUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          ))}
        </div>
      ) : (
        <div className="bp-album" aria-hidden="true">
          {ALBUM.map((index) => (
            <i key={index} data-on={index < (board.photoCount ?? 0) ? "" : undefined} />
          ))}
        </div>
      )}
      <p className="oml-p">
        {t("photosCount", { n: board.photoCount })}
        {board.hasCover === false ? ` · ${t("coverNo")}` : null}
        {board.photoCount < MIN_PHOTOS ? ` · ${t("photosGoal", { n: MIN_PHOTOS })}` : null}
      </p>
    </>
  );
}

export function GooglePhotosLink() {
  const t = useTranslations("app.profile");
  return (
    <a className="oml-btn2 oml-sm" href={GOOGLE_PHOTOS} target="_blank" rel="noopener noreferrer">
      {t("openGoogle")}
      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}
