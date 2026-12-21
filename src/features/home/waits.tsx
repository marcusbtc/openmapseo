import Link from "next/link";

import type { Translate } from "@/features/health/types";
import { Icon } from "@/features/home/charts";
import { PRIORITY_ATTR, type Wait } from "@/features/home/model";

export function Phone({
  t,
  itemName,
  waits,
  prontos,
  total,
}: {
  t: Translate;
  itemName: (id: string) => string;
  waits: Wait[];
  prontos: number | null;
  total: number | null;
}) {
  return (
    <div className="in-phone">
      <div className="in-mob-kpis">
        <div className="oml-tile in-mob-kpi">
          <span className="in-mob-label">{t("avgRank")}</span>
          <span className="in-mob-num" data-empty="">
            –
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
                <Link href={e.href} className="in-mob-action">
                  {x.acao}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function Focus({ t, espera, itemName }: { t: Translate; espera: Wait | null; itemName: (id: string) => string }) {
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
  return (
    <section className="oml-card in-focus" aria-labelledby="in-foco-h">
      <h2 id="in-foco-h" className="in-focus-k">
        {t("focusTitle")}
      </h2>
      <p className="in-focus-title">{title}</p>
      <p className="in-focus-body">{body}</p>
      <div className="oml-row in-focus-actions">
        <Link className="oml-btn" href={action.href}>
          {action.rotulo}
        </Link>
        <Link className="oml-btn3" href="/app/grid">
          {t("seeGrid")}
        </Link>
      </div>
    </section>
  );
}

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

export function WaitRow({ e, t, itemName }: { e: Wait; t: Translate; itemName: (id: string) => string }) {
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
      <Link className="oml-btn2 oml-sm in-item-action" href={e.href}>
        {acao}
      </Link>
    </li>
  );
}
