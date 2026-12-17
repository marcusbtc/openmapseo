import Link from "next/link";
import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import type { VisualState } from "@/ui/state/state";
import type { IdItem, PublicProfile } from "@/features/health/health";

import { attributeName, preAnalysisCopy } from "@/features/pre-analysis/copy";

import { AttentionState } from "./card";

export type ParsedDetails = { perfil: PublicProfile; states: Partial<Record<IdItem, VisualState>> };

function Header({ id, titulo, children }: { id: string; titulo: string; children?: ReactNode }) {
  return (
    <div className="oml-row oml-sp">
      <h2 className="oml-h2" id={id}>
        {titulo}
      </h2>
      {children}
    </div>
  );
}

const State = AttentionState;

function readable(value: string): string {
  if (!/^[a-z0-9_]+$/.test(value)) return value;
  const words = value.replace(/^(has|is)_/, "").replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function Description({ d, t, ts }: { d: ParsedDetails; t: Translate; ts: Translate }) {
  const text = (d.perfil.description ?? "").trim();
  return (
    <section className="oml-card" aria-labelledby="perfil-descricao" data-profile="description">
      <Header id="perfil-descricao" titulo={t("descriptionTitle")}>
        <span className="oml-row profile-head-end">
          <span className="oml-s">{t("descriptionCount", { n: text.length })}</span>
          <State estado={d.states.descricao} ts={ts} />
        </span>
      </Header>
      {text ? <p className="oml-p profile-desc">{text}</p> : <p className="oml-s">{t("descriptionEmpty")}</p>}
    </section>
  );
}

function Chips({ id, items, titulo, count, vazio, estado, ts, datum }: { id: string; items: string[]; titulo: string; count: string; vazio: string; estado: VisualState | undefined; ts: Translate; datum: string }) {
  return (
    <section className="oml-card" aria-labelledby={id} data-profile={datum}>
      <Header id={id} titulo={titulo}>
        <span className="oml-row profile-head-end">
          <span className="oml-s">{count}</span>
          <State estado={estado} ts={ts} />
        </span>
      </Header>
      {items.length > 0 ? (
        <ul className="profile-chips">
          {items.map((s, i) => (
            <li key={`${i}-${s}`} className="oml-chip profile-chip">
              {s}
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-s">{vazio}</p>
      )}
    </section>
  );
}

export function Services({ d, t, ts }: { d: ParsedDetails; t: Translate; ts: Translate }) {
  const items = d.perfil.services.map((s) => s.trim()).filter(Boolean);
  return (
    <Chips
      id="perfil-servicos"
      datum="servicos"
      items={items}
      titulo={t("servicesTitle")}
      count={t("servicesCount", { n: items.length })}
      vazio={t("servicesEmpty")}
      estado={d.states.servicos}
      ts={ts}
    />
  );
}

function attributeLabel(value: string, locale: string): string {
  return /^[a-z0-9_]+$/.test(value) ? attributeName(value, preAnalysisCopy(locale)) : readable(value);
}

export function Attributes({ d, t, ts, locale }: { d: ParsedDetails; t: Translate; ts: Translate; locale: string }) {
  const items = d.perfil.attributes.map((s) => s.trim()).filter(Boolean).map((s) => attributeLabel(s, locale));
  return (
    <Chips
      id="perfil-atributos"
      datum="atributos"
      items={items}
      titulo={t("attributesTitle")}
      count={t("attributesCount", { n: items.length })}
      vazio={t("attributesEmpty")}
      estado={d.states.atributos}
      ts={ts}
    />
  );
}

export function Hours({ d, t, ts }: { d: ParsedDetails; t: Translate; ts: Translate }) {
  const days = d.perfil.daysWithHours;
  return (
    <section className="oml-card" aria-labelledby="perfil-horario" data-profile="hours">
      <Header id="perfil-horario" titulo={t("hoursTitle")}>
        <State estado={d.states.horario} ts={ts} />
      </Header>
      <p className="oml-p">{t("hoursDays", { n: days })}</p>
      <p className="oml-s">{t("hoursNote")}</p>
    </section>
  );
}

export function Photos({ d, t, ts }: { d: ParsedDetails; t: Translate; ts: Translate }) {
  return (
    <section className="oml-card" aria-labelledby="perfil-fotos" data-profile="photos">
      <Header id="perfil-fotos" titulo={t("photosTitle")}>
        <State estado={d.states.fotos} ts={ts} />
      </Header>
      <p className="oml-num">{t("photosCount", { n: d.perfil.photoCount })}</p>
      <p className="oml-s">
        {d.perfil.hasCover ? t("coverYes") : t("coverNo")} <State estado={d.states.capa} ts={ts} />
      </p>
    </section>
  );
}

export function NoDetails({ t }: { t: Translate }) {
  return (
    <section className="oml-empty" data-profile="no-details">
      <p className="oml-p">{t("notReadBody")}</p>
      <Link className="oml-btn" href="/app/health">
        {t("openHealth")}
      </Link>
    </section>
  );
}
