import { Star } from "lucide-react";
import type { ReactNode } from "react";

import { STATE_ATTR, type VisualState } from "@/ui/state/state";

import { fixId, ITEM_ATTR } from "./fixes";
import { MIN_PHOTOS, type HealthItem, type IdItem, type PublicProfile } from "./health";
import { ItemIcon } from "./item-icon";
import type { Translate } from "./types";

const FIELDS = ["categoria", "descricao", "servicos", "horario", "telefone", "site", "endereco", "atributos"] as const satisfies readonly IdItem[];
const CHIPS_SHOWN = 3;
const ALBUM = Array.from({ length: MIN_PHOTOS }, (_, n) => n);
const AWNING = [0, 1, 2, 3, 4, 5];
const WEEK = [0, 1, 2, 3, 4, 5, 6];

function stateOf(item: HealthItem | undefined): VisualState {
  return item?.estado ?? "desconhecido";
}

function present(values: readonly string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

function hostOf(site: string): string {
  return site.trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/[/?#].*$/, "");
}

function Slot({ id, item, linked, className, children }: { id: IdItem; item: HealthItem | undefined; linked: boolean; className: string; children: ReactNode }) {
  const state = stateOf(item);
  const attributes = { className, "data-state": STATE_ATTR[state], "data-slot": ITEM_ATTR[id] };
  if (!linked || state === "ok" || !item) return <div {...attributes}>{children}</div>;
  return (
    <a {...attributes} href={`#${fixId(id)}`}>
      {children}
    </a>
  );
}

function Gain({ item, t }: { item: HealthItem | undefined; t: Translate }) {
  if (!item || item.pointsLost === 0) return null;
  return <span className="health-gain">+{t("points", { n: item.pointsLost })}</span>;
}

function Storefront() {
  return (
    <svg className="health-storefront" viewBox="0 0 160 100" aria-hidden="true">
      <path className="health-shop-wall" d="M24 34h112v66H24z" />
      <path className="health-shop-glass" d="M34 58h52v28H34z" />
      <path className="health-shop-door" d="M100 56h24v44h-24z" />
      {AWNING.map((n) => (
        <path key={n} className={n % 2 ? "health-shop-light" : "health-shop-dark"} d={`M${20 + n * 20} 26h20v18a10 8 0 0 1-20 0z`} />
      ))}
      <path className="health-shop-dark" d="M20 20h120v6H20z" />
    </svg>
  );
}

function FieldValue({ id, item, profile, t }: { id: IdItem; item: HealthItem | undefined; profile: PublicProfile; t: Translate }) {
  const detail = item ? t(`detail.${item.detalhe.chave}`, item.detalhe.valores) : t("listing.unknown");
  if (!item || item.estado === "falta") return <span className="health-slot-value">{detail}</span>;
  if (id === "descricao") return <span className="health-slot-value health-slot-clamp">{profile.description}</span>;
  if (id === "telefone") return <span className="health-slot-value">{profile.phone}</span>;
  if (id === "site") return <span className="health-slot-value">{hostOf(profile.site ?? "")}</span>;
  if (id === "horario") {
    return (
      <span className="health-slot-value health-week-line">
        <span className="health-week" aria-hidden="true">
          {WEEK.map((day) => (
            <i key={day} data-on={day < profile.daysWithHours ? "" : undefined} />
          ))}
        </span>
        {t("listing.days", { n: profile.daysWithHours })}
      </span>
    );
  }
  if (id === "servicos") {
    const services = present(profile.services);
    return (
      <span className="health-slot-value health-slot-chips">
        {services.slice(0, CHIPS_SHOWN).map((service, index) => (
          <span key={`${index}-${service}`}>{service}</span>
        ))}
        {services.length > CHIPS_SHOWN ? <span>+{services.length - CHIPS_SHOWN}</span> : null}
      </span>
    );
  }
  if (id === "categoria") return <span className="health-slot-value">{present([profile.primaryCategory ?? "", ...profile.additionalCategories.slice(0, 2)]).join(", ")}</span>;
  return <span className="health-slot-value">{detail}</span>;
}

export function ListingPreview({ name, profile, items, rating, linked, t }: { name: string; profile: PublicProfile | null; items: readonly HealthItem[]; rating?: ReactNode; linked: boolean; t: Translate }) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const claimed = byId.get("reivindicado");
  const photos = byId.get("fotos");
  const cover = byId.get("capa");
  return (
    <div className="health-listing" role="group" aria-label={t("listing.title")} data-health="listing" data-empty={profile ? undefined : ""}>
      <div className="health-listing-face">
        <div className="health-mosaic">
          <Slot id="capa" item={cover} linked={linked} className="health-photo health-photo-cover">
            {cover?.estado === "ok" ? <Storefront /> : <ItemIcon id="capa" size={22} />}
            <span className="health-photo-name">{t("item.capa")}</span>
            <Gain item={cover} t={t} />
          </Slot>
          <Slot id="fotos" item={photos} linked={linked} className="health-photo">
            <span className="health-album" aria-hidden="true">
              {ALBUM.map((n) => (
                <i key={n} data-on={profile && n < profile.photoCount ? "" : undefined} />
              ))}
            </span>
            <span className="health-photo-name">{profile ? t("listing.photos", { n: profile.photoCount }) : t("item.fotos")}</span>
            <Gain item={photos} t={t} />
          </Slot>
        </div>
        <p className="health-listing-name">{name}</p>
        {profile ? (
          <Slot id="reivindicado" item={claimed} linked={linked} className="health-claimed">
            <ItemIcon id="reivindicado" size={15} />
            <span>{claimed ? t(`detail.${claimed.detalhe.chave}`) : `${t("item.reivindicado")}: ${t("listing.unknown")}`}</span>
            <Gain item={claimed} t={t} />
          </Slot>
        ) : null}
        {rating ? (
          <p className="health-listing-rating" data-rated={profile && profile.googleRating !== null ? "" : undefined}>
            <Star size={14} strokeWidth={0} fill="currentColor" aria-hidden="true" />
            <span>{rating}</span>
          </p>
        ) : null}
      </div>
      <ul className="health-fields">
        {FIELDS.map((id) => {
          const item = byId.get(id);
          return (
            <li key={id}>
              <Slot id={id} item={item} linked={linked} className="health-fact">
                <ItemIcon id={id} />
                <span className="health-slot-name">{t(`item.${id}`)}</span>
                {profile ? <FieldValue id={id} item={item} profile={profile} t={t} /> : <i className="health-slot-blank" aria-hidden="true" />}
                <Gain item={item} t={t} />
              </Slot>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
