"use client";

import { useTranslations } from "next-intl";

import { initials } from "@/features/home/model";
import type { AccountGroup } from "@/platform/google-business/locations-selection";

export function AccountSection({
  group: g,
  total,
  markedItems,
  podeEditar,
  mark,
}: {
  group: AccountGroup;
  total: number | undefined;
  markedItems: ReadonlySet<string>;
  podeEditar: boolean;
  mark: (ids: readonly string[], enable: boolean) => void;
}) {
  const t = useTranslations("app.empresas");
  const ids = g.locais.map((l) => l.id);
  const usedInGroup = g.locais.filter((l) => markedItems.has(l.id)).length;
  const all = usedInGroup === ids.length;
  const titleId = `emp-g-${g.id.replace(/\W/g, "")}`;
  return (
    <section className="oml-card biz-oml-group" aria-labelledby={titleId} data-account={g.id}>
      <div className="oml-row oml-sp">
        <div className="oml-col biz-oml-group-text">
          <h2 className="oml-h3 biz-oml-group-name" id={titleId}>
            {g.nome} · {t(`type.${g.tipo}`)}
          </h2>
          <span className="oml-s biz-oml-group-count">{t("groupCount", { used: usedInGroup, total: total ?? ids.length })}</span>
        </div>
        {podeEditar ? (
          <button
            type="button"
            className="oml-btn3 oml-sm"
            aria-label={all ? t("clearGroupAria", { name: g.nome }) : t("markGroupAria", { name: g.nome })}
            onClick={() => mark(ids, !all)}
          >
            {all ? t("clearGroup") : t("markGroup")}
          </button>
        ) : null}
      </div>
      <ul className="biz-oml-list">
        {g.locais.map((l) => {
          const rating = l.fechada ? t("closed") : l.verificada === false ? t("notVerified") : null;
          const sub = [l.endereco ?? l.city ?? t("noAddress"), l.category].filter(Boolean).join(" · ");
          return (
            <li key={l.id}>
              <label className="oml-tile oml-choice oml-choice-row biz-oml-line">
                <input type="checkbox" checked={markedItems.has(l.id)} disabled={!podeEditar} onChange={(e) => mark([l.id], e.target.checked)} />
                <span className="biz-oml-initials" aria-hidden="true">
                  {initials(l.title)}
                </span>
                <span className="biz-oml-line-text">
                  <strong>{l.title}</strong>
                  <small className="oml-s">{sub}</small>
                  {rating ? <small className="oml-s oml-warn">{rating}</small> : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
