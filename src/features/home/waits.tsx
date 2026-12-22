import { Activity, AlertCircle, ArrowRight, Bell, Coins, Crosshair, Grid3X3, MapPin } from "lucide-react";
import Link from "next/link";

import type { Translate } from "@/features/health/types";
import { Icon } from "@/features/home/charts";
import { PRIORITY_ATTR, type Wait } from "@/features/home/model";
import { OpenProfile, type ProfileOpener } from "@/features/home/open-profile";

export function Phone({
  t,
  itemName,
  waits,
  opener,
  avgRank,
  num,
  prontos,
  total,
}: {
  t: Translate;
  itemName: (id: string) => string;
  waits: Wait[];
  opener: ProfileOpener;
  avgRank: number | null;
  num: Intl.NumberFormat;
  prontos: number | null;
  total: number | null;
}) {
  return (
    <div className="in-phone">
      <div className="in-mob-kpis">
        <div className="oml-tile in-mob-kpi">
          <span className="in-mob-label">{t("avgRank")}</span>
          <span className="in-mob-num" data-empty={avgRank === null ? "" : undefined}>
            {avgRank === null ? "–" : num.format(avgRank)}
          </span>
        </div>
        <div className="oml-tile in-mob-kpi">
          <span className="in-mob-label">{t("fieldsReady")}</span>
          <span className="in-mob-num" data-empty={prontos === null ? "" : undefined}>
            {prontos === null ? "–" : prontos}
            {total !== null ? <span className="in-mob-of">/{total}</span> : null}
          </span>
        </div>
      </div>
      {waits.length ? (
        <ul className="oml-card in-mob-list" aria-label={t("waitingTitle")}>
          {waits.slice(0, 3).map((e, i) => {
            const x = waitText(e, t, itemName);
            return (
              <li key={i} className="in-mob-item">
                <span className="in-mob-dot" data-prio={PRIORITY_ATTR[e.priority]} aria-hidden="true" />
                <span className="in-mob-title">
                  {x.titulo}
                  {x.perfil ? <span className="in-mob-profile">{x.perfil}</span> : null}
                </span>
                <OpenProfile opener={opener} profileId={waitProfile(e)} href={e.href} className="in-mob-action">
                  {x.acao}
                </OpenProfile>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function Focus({
  t,
  espera,
  viewedId,
  opener,
  itemName,
  telemetry,
  telemetryLabels,
  intNum,
}: {
  t: Translate;
  espera: Wait | null;
  viewedId: string | null;
  opener: ProfileOpener;
  itemName: (id: string) => string;
  telemetry: { profiles: number; read: number; grids: number; waiting: number; credits: number | null };
  telemetryLabels: { profiles: string; read: string; grids: string; waiting: string; credits: string };
  intNum: Intl.NumberFormat;
}) {
  const profileId = (espera && waitProfile(espera)) ?? viewedId;
  let title = t("focusClear");
  let body = t("focusClearBody");
  let action = { href: "/app/grid", rotulo: t("scan") };
  if (espera?.tipo === "item") {
    title = t("focusItem", { item: itemName(espera.item), profile: espera.perfil, points: espera.pontos });
    body = t("focusItemBody");
    action = { href: espera.href, rotulo: t("actOpenHealth") };
  } else if (espera?.tipo === "ler") {
    title = t("focusRead", { profile: espera.perfil });
    body = t("focusReadBody");
    action = { href: espera.href, rotulo: t("actRead") };
  } else if (espera?.tipo === "creditos") {
    title = t("focusCredits");
    body = t("focusCreditsBody");
    action = { href: espera.href, rotulo: t("actCredits") };
  } else if (espera?.tipo === "conectar") {
    title = t("focusConnect");
    body = t("focusConnectBody");
    action = { href: espera.href, rotulo: t("actConnect") };
  }
  const secondary =
    action.href === "/app/grid"
      ? { href: "/app/health", rotulo: t("actOpenHealth") }
      : { href: "/app/grid", rotulo: t("seeGrid") };
  const stats = [
    { label: telemetryLabels.profiles, value: intNum.format(telemetry.profiles), StatIcon: MapPin },
    { label: telemetryLabels.read, value: `${intNum.format(telemetry.read)}/${intNum.format(telemetry.profiles)}`, StatIcon: Activity },
    { label: telemetryLabels.grids, value: `${intNum.format(telemetry.grids)}/${intNum.format(telemetry.profiles)}`, StatIcon: Grid3X3 },
    { label: telemetryLabels.waiting, value: intNum.format(telemetry.waiting), StatIcon: AlertCircle },
    ...(telemetry.credits === null ? [] : [{ label: telemetryLabels.credits, value: intNum.format(telemetry.credits), StatIcon: Coins, accent: true }]),
  ];
  return (
    <section className="oml-card in-focus" aria-labelledby="in-foco-h">
      <div className="in-focus-main">
        <div className="in-focus-head">
          <span className="in-focus-icon" aria-hidden="true">
            <Crosshair size={14} strokeWidth={2} />
          </span>
          <h2 id="in-foco-h" className="in-focus-k">
            {t("focusTitle")}
          </h2>
        </div>
        <p className="in-focus-title">{title}</p>
        <p className="in-focus-body">{body}</p>
        <div className="oml-row in-focus-actions">
          <OpenProfile opener={opener} profileId={profileId} className="oml-btn" href={action.href}>
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            {action.rotulo}
          </OpenProfile>
          <OpenProfile opener={opener} profileId={profileId} className="oml-btn3" href={secondary.href}>
            {secondary.rotulo}
          </OpenProfile>
        </div>
      </div>
      <dl className="in-focus-telemetry">
        {stats.map(({ label, value, StatIcon, accent }) => (
          <div key={label} className="in-focus-stat">
            <dt>
              <StatIcon size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
            </dt>
            <dd data-accent={accent ? "" : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const waitProfile = (e: Wait) => ("profileId" in e ? e.profileId : null);

type WaitText = { titulo: string; corpo: string; perfil: string | null; acao: string; icon: "pino" | "estrela" | "lista" | "relogio" };

function waitText(e: Wait, t: Translate, itemName: (id: string) => string): WaitText {
  let title: string;
  let body: string;
  let profile: string | null = null;
  let action: string;
  let icon: "pino" | "estrela" | "lista" | "relogio" = "lista";
  switch (e.tipo) {
    case "item":
      title = t(e.falta ? "waitItemMissing" : "waitItemPartial", { item: itemName(e.item) });
      body = t("waitItemBody", { points: e.pontos });
      profile = e.perfil;
      action = t("review");
      icon = "pino";
      break;
    case "ler":
      title = t("waitRead");
      body = t("waitReadBody");
      profile = e.perfil;
      action = t("readNow");
      icon = "relogio";
      break;
    case "creditos":
      title = t("actCredits");
      body = t("waitCreditsBody");
      action = t("open");
      icon = "estrela";
      break;
    case "conectar":
      title = t("actConnect");
      body = t("focusConnectBody");
      action = t("open");
      break;
  }
  return { titulo: title, corpo: body, perfil: profile, acao: action, icon };
}

function WaitRow({ e, t, itemName, opener }: { e: Wait; t: Translate; itemName: (id: string) => string; opener: ProfileOpener }) {
  const { titulo, corpo, perfil, acao, icon } = waitText(e, t, itemName);
  return (
    <li className="in-item">
      <span className="in-item-icon" data-prio={PRIORITY_ATTR[e.priority]}>
        <Icon nome={icon} />
      </span>
      <div className="oml-col in-item-text">
        <span className="oml-row in-item-title">
          <span>{titulo}</span>
          <span className="in-prio" data-prio={PRIORITY_ATTR[e.priority]}>
            {t(`prio.${e.priority}`)}
          </span>
        </span>
        <span className="in-item-body">
          {perfil ? <strong>{perfil}</strong> : null}
          {perfil ? " · " : null}
          {corpo}
        </span>
      </div>
      <OpenProfile opener={opener} profileId={waitProfile(e)} className="oml-btn2 oml-sm in-item-action" href={e.href}>
        {acao}
      </OpenProfile>
    </li>
  );
}

const WAITS_SHOWN = 6;

export function WaitingCard({ t, waits, itemName, opener }: { t: Translate; waits: Wait[]; itemName: (id: string) => string; opener: ProfileOpener }) {
  return (
    <section aria-labelledby="in-espera" className="oml-card in-waiting">
      <div className="oml-row oml-sp">
        <h2 id="in-espera" className="oml-h2 oml-section-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Bell size={15} strokeWidth={1.8} />
          </span>
          {t("waitingTitle")}
        </h2>
        {waits.length ? <span className="oml-s oml-mono">{waits.length > WAITS_SHOWN ? t("waitingShown", { shown: WAITS_SHOWN, n: waits.length }) : t("waitingCount", { n: waits.length })}</span> : null}
      </div>
      {waits.length ? (
        <ul className="in-list">
          {waits.slice(0, WAITS_SHOWN).map((e, i) => (
            <WaitRow key={i} e={e} t={t} itemName={itemName} opener={opener} />
          ))}
        </ul>
      ) : (
        <p className="oml-p">{t("waitingEmpty")}</p>
      )}
      <div className="oml-row in-extras">
        <Link className="oml-btn3 oml-sm" href="/app/pre-analysis">
          {t("read")}
        </Link>
      </div>
    </section>
  );
}
