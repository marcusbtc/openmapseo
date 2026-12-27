"use client";

import { ArrowUpRight, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ITEM_ATTR } from "@/features/health/fixes";
import type { IdItem } from "@/features/health/health";
import { MIN_PHOTOS } from "@/features/health/minimums";
import { ItemIcon } from "@/features/health/item-icon";
import { DAYS, DESCRIPTION_MAX } from "@/platform/google-business/listing";
import type { ProfilePhoto } from "@/platform/google-business/media";
import { STATE_ATTR, type VisualState } from "@/ui/state/state";

import type { Board, Field, OpeningHours } from "./board";
import { isUnread, weekOf } from "./board-reading";
import { GOOGLE, type EditableItem } from "./panel";
import type { BoardEdits } from "./use-board-edits";

const PHOTOS_SHOWN = 5;
const CHIPS_SHOWN = 12;
const ALBUM = Array.from({ length: MIN_PHOTOS }, (_, index) => index);
const STATE_WORD: Record<VisualState, "partial" | "missing" | null> = { ok: null, parcial: "partial", falta: "missing", desconhecido: null };

function EditButton({ item, title, edits }: { item: EditableItem; title: string; edits: BoardEdits }) {
  const t = useTranslations("app.profile");
  const listing = useTranslations("app.fichaGoogle");
  const busy = edits.busy !== null;
  const opening = edits.busy === item;
  return (
    <button type="button" className="oml-btn2 oml-sm" onClick={busy ? undefined : () => edits.open(item)} aria-disabled={busy} aria-busy={opening} aria-label={opening ? undefined : t("editField", { field: title })}>
      {opening ? t("reading") : listing("edit")}
    </button>
  );
}

export function BoardCard({ id, state, edits, action, children }: { id: IdItem; state: VisualState; edits: BoardEdits; action?: ReactNode; children: ReactNode }) {
  const t = useTranslations("app.profile");
  const status = useTranslations("app.status");
  const word = STATE_WORD[state];
  const title = t(`${ITEM_ATTR[id]}Title`);
  const edit = edits.can(id) ? <EditButton item={id} title={title} edits={edits} /> : null;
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
        {action || edit ? (
          <div className="oml-row bp-card-actions">
            {action}
            {edit}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Hours({ hours }: { hours: Field<OpeningHours> }) {
  const t = useTranslations("app.profile");
  const listing = useTranslations("app.fichaGoogle");
  if (!hours.value) return <Nothing state={hours.state} />;
  if ("week" in hours.value) {
    return (
      <dl className="bp-week">
        {weekOf(hours.value.week, DAYS).map(({ day, bars, periods }) => (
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
                    <span key={period.opens}>{period.opens === "00:00" && period.closes === "24:00" ? listing("allDay") : `${period.opens} – ${period.closes}`}</span>
                  ))
                : listing("closed")}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  const { days } = hours.value;
  return (
    <>
      <div className="bp-days" aria-hidden="true">
        {DAYS.map((day, index) => (
          <i key={day} data-on={index < days ? "" : undefined} />
        ))}
      </div>
      <p className="oml-p">{t("hoursDays", { n: days })}</p>
    </>
  );
}

export function Description({ description }: { description: Field<string> }) {
  const t = useTranslations("app.profile");
  if (!description.value) return <Nothing state={description.state} />;
  return (
    <>
      <p className="oml-p profile-desc">{description.value}</p>
      <p className="oml-s">{t("descriptionCount", { n: [...description.value].length, max: DESCRIPTION_MAX })}</p>
    </>
  );
}

function Nothing({ state }: { state: VisualState }) {
  const t = useTranslations("app.profile");
  return <p className="oml-p bp-nothing">{t(state === "desconhecido" ? "notReadYet" : "emptyOnGoogle")}</p>;
}

export function Chips({ names: { value: values, state }, checked = false }: { names: Field<string[]>; checked?: boolean }) {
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

export function Photos({ fields: { fotos: photoCount, capa: cover }, photos }: { fields: Board["fields"]; photos: ProfilePhoto[] }) {
  const t = useTranslations("app.profile");
  if (isUnread(photoCount)) return <Nothing state={photoCount.state} />;
  const count = photoCount.value ?? 0;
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
            <i key={index} data-on={index < count ? "" : undefined} />
          ))}
        </div>
      )}
      <p className="oml-p">
        {t("photosCount", { n: count })}
        {cover.state === "falta" ? ` · ${t("coverNo")}` : null}
        {count < MIN_PHOTOS ? ` · ${t("photosGoal", { n: MIN_PHOTOS })}` : null}
      </p>
    </>
  );
}

export function GooglePhotosLink() {
  const t = useTranslations("app.profile");
  return (
    <a className="oml-btn2 oml-sm" href={GOOGLE} target="_blank" rel="noopener noreferrer">
      {t("openGoogle")}
      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
    </a>
  );
}
