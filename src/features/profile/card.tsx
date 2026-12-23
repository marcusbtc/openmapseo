import { Building2, Database, FileText, Globe, Home, MapPin, Phone, ShieldCheck, Star, Tag, Tags } from "lucide-react";
import Link from "@/ui/app/link";
import type { ReactNode } from "react";

import { dateTime } from "@/features/health/screen";
import type { Translate } from "@/features/health/types";
import { STATE_ATTR, type Count, type VisualState } from "@/ui/state/state";
import type { Card, FieldKey } from "@/features/gbp/card";

const KEYWORD: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };
const COLOR: Record<VisualState, string> = { ok: "oml-ok", parcial: "oml-warn", falta: "oml-bad", desconhecido: "profile-state--muted" };

export function KeywordState({ estado, ts }: { estado: VisualState; ts: Translate }) {
  return (
    <span className={`profile-state ${COLOR[estado]}`.trim()} data-state={STATE_ATTR[estado]}>
      {ts(KEYWORD[estado])}
    </span>
  );
}

export function AttentionState({ estado, ts }: { estado: VisualState | undefined; ts: Translate }) {
  return estado && estado !== "ok" ? <KeywordState estado={estado} ts={ts} /> : null;
}

function StatesSummary({ count, ts }: { count: Count; ts: Translate }) {
  const order: VisualState[] = ["ok", "parcial", "falta", "desconhecido"];
  const presentItems = order.filter((e) => count[e] > 0);
  if (presentItems.length === 0) return null;
  const aria = ts("summaryAria", { ok: count.ok, partial: count.parcial, missing: count.falta, unknown: count.desconhecido });
  return (
    <span className="oml-s" role="img" aria-label={aria} data-profile="summary">
      {presentItems.map((e, i) => (
        <span key={e} data-state={STATE_ATTR[e]}>
          {i > 0 ? " · " : null}
          <span className="oml-mono">{count[e]}</span> {ts(KEYWORD[e])}
        </span>
      ))}
    </span>
  );
}

const FIELD_ATTR: Record<FieldKey, string> = { categoria: "category", endereco: "address", telefone: "phone", site: "website", reivindicado: "claimed", nota: "rating" };

type FieldRow = { chave: FieldKey; rotulo: string; texto: ReactNode };

function Row({ rotulo, icon, children, fim, atributos }: { rotulo: string; icon?: ReactNode; children: ReactNode; fim?: ReactNode; atributos?: Record<string, string> }) {
  return (
    <div className="oml-li profile-li" {...atributos}>
      <span className="profile-label">
        {icon}
        {rotulo}
      </span>
      <span className="profile-value">{children}</span>
      {fim}
    </div>
  );
}

const FIELD_ICONS: Record<FieldKey, ReactNode> = {
  categoria: <Tag size={14} strokeWidth={1.75} aria-hidden="true" />,
  endereco: <Home size={14} strokeWidth={1.75} aria-hidden="true" />,
  telefone: <Phone size={14} strokeWidth={1.75} aria-hidden="true" />,
  site: <Globe size={14} strokeWidth={1.75} aria-hidden="true" />,
  reivindicado: <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />,
  nota: <Star size={14} strokeWidth={1.75} aria-hidden="true" />,
};

export function ProfileCard({ cartao, t, ts, locale }: { cartao: Card; t: Translate; ts: Translate; locale: string }) {
  const number = (n: number, houses = 1) => n.toLocaleString(locale, { minimumFractionDigits: houses, maximumFractionDigits: houses });
  const rows: FieldRow[] = [
    { chave: "categoria", rotulo: t("rowCategory"), texto: cartao.categoria ? cartao.categoria.valor.principal : t("valueMissing") },
    { chave: "endereco", rotulo: t("rowAddress"), texto: cartao.endereco ?? t("valueMissing") },
    { chave: "telefone", rotulo: t("rowPhone"), texto: cartao.telefone ? cartao.telefone.valor : t("valueMissing") },
    { chave: "site", rotulo: t("rowSite"), texto: cartao.site ? cartao.site.valor : t("valueMissing") },
    { chave: "reivindicado", rotulo: t("rowClaimed"), texto: cartao.reivindicado ? (cartao.reivindicado.valor ? t("yes") : t("no")) : t("valueMissing") },
    {
      chave: "nota",
      rotulo: t("rowRating"),
      texto: cartao.nota ? t("ratingValue", { value: number(cartao.nota.valor.valor), total: cartao.nota.valor.total }) : t("valueMissing"),
    },
  ];
  const rowOf = (l: FieldRow) => {
    const state = cartao.states[l.chave];
    return (
      <Row key={l.chave} rotulo={l.rotulo} icon={FIELD_ICONS[l.chave]} fim={<AttentionState estado={state} ts={ts} />} atributos={{ "data-field": FIELD_ATTR[l.chave], "data-state": STATE_ATTR[state] }}>
        {state === "desconhecido" ? null : l.texto}
      </Row>
    );
  };
  const extras = cartao.categoria?.valor.extras ?? [];

  return (
    <section className="oml-card" aria-labelledby="perfil-basico-titulo" data-profile="card">
      <div className="oml-row oml-sp">
        <h2 className="oml-h2 oml-section-title" id="perfil-basico-titulo">
          <span className="oml-section-icon" aria-hidden="true">
            <FileText size={15} strokeWidth={1.8} />
          </span>
          {t("basicTitle")}
        </h2>
        <StatesSummary count={cartao.count} ts={ts} />
      </div>
      {cartao.cidade === null ? (
        <p className="oml-notice" data-tone="bad" data-profile="no-city">
          {t("cityMissing")}
        </p>
      ) : null}
      {cartao.origem === "manual" ? (
        <p className="oml-notice" data-profile="typed">
          {t("typedNotice")}
        </p>
      ) : null}
      <div>
        <Row rotulo={t("rowName")} icon={<Building2 size={14} strokeWidth={1.75} aria-hidden="true" />}>
          {cartao.nome}
        </Row>
        <Row rotulo={t("fieldCity")} icon={<MapPin size={14} strokeWidth={1.75} aria-hidden="true" />}>
          {cartao.cidade ?? <span className="oml-s">{t("cityUnset")}</span>}
        </Row>
        {rows.slice(0, 1).map(rowOf)}
        {cartao.categoria ? (
          <Row rotulo={t("rowMoreCategories")} icon={<Tags size={14} strokeWidth={1.75} aria-hidden="true" />}>
            {extras.length > 0 ? extras.join(", ") : t("noneValue")}
          </Row>
        ) : null}
        {rows.slice(1).map(rowOf)}
        <Row rotulo={t("rowSource")} icon={<Database size={14} strokeWidth={1.75} aria-hidden="true" />}>
          {cartao.origem === "dataforseo" ? t("originRead") : cartao.origem === "google_empresa" ? t("originGoogle") : t("originTyped")}
        </Row>
      </div>
    </section>
  );
}

export function Identifiers({ cartao, t, locale }: { cartao: Card; t: Translate; locale: string }) {
  return (
    <details className="profile-fold" data-profile="ids">
      <summary>{t("idsTitle")}</summary>
      <div className="profile-fold-body">
        {cartao.placeId ? (
          <Row rotulo={t("rowPlaceId")}>
            <code className="oml-mono">{cartao.placeId}</code>
          </Row>
        ) : null}
        {cartao.cid ? (
          <Row rotulo={t("rowCid")}>
            <code className="oml-mono">{cartao.cid}</code>
          </Row>
        ) : null}
        <Row rotulo={t("rowConnectedAt")}>
          <span className="oml-mono">{dateTime(cartao.connectedAt, locale)}</span>
        </Row>
      </div>
    </details>
  );
}

export function LatestReading({ cartao, t, locale }: { cartao: Card; t: Translate; locale: string }) {
  const reading = cartao.leitura;
  if (!reading) return null;
  return (
    <section className="oml-tile" aria-labelledby="perfil-leitura-titulo" data-profile="reading">
      <h2 className="oml-s profile-tile-title" id="perfil-leitura-titulo">
        {t("readingTitle")}
      </h2>
      <p className="oml-num profile-num">
        <strong>{reading.healthScore}</strong>
      </p>
      <p className="oml-s">
        {t("healthOutOf")} · {t("readingAt", { date: dateTime(reading.lidaEm, locale) })}
      </p>
    </section>
  );
}

export function NoProfile({ t, manage = false }: { t: Translate; manage?: boolean }) {
  return (
    <section className="oml-empty" data-profile="no-profile">
      <p className="oml-p">{t("noProfile")}</p>
      {manage ? (
        <Link className="oml-btn2" href="/app/connections/businesses">
          {t("manageBusinesses")}
        </Link>
      ) : null}
    </section>
  );
}
