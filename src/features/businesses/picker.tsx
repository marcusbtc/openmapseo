"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";
import { groupByAccount, matchesSearch, type ListedLocation } from "@/platform/google-business/locations-selection";

type Notice = { tipo: "ok" | "erro"; texto: string };

export function BusinessPicker({
  locais,
  listedAt,
  podeEditar,
  primeiraVez,
  listNotice,
  save,
  update,
}: {
  locais: ListedLocation[];
  listedAt: string | null;
  podeEditar: boolean;
  primeiraVez: boolean;
  listNotice: Notice | null;
  save: (ids: string[]) => Promise<BusinessesResult>;
  update: () => Promise<BusinessesResult>;
}) {
  const t = useTranslations("app.empresas");
  const initial = useMemo(() => new Set(locais.filter((l) => l.selecionada).map((l) => l.id)), [locais]);
  const [rawMarked, setMarked] = useState<ReadonlySet<string>>(initial);
  const [rawBase, setBase] = useState<ReadonlySet<string>>(initial);
  const currentIds = useMemo(() => new Set(locais.map((l) => l.id)), [locais]);
  const markedItems = useMemo(() => new Set([...rawMarked].filter((id) => currentIds.has(id))), [rawMarked, currentIds]);
  const base = useMemo(() => new Set([...rawBase].filter((id) => currentIds.has(id))), [rawBase, currentIds]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice | null>(listNotice);
  const [pending, start] = useTransition();

  const shown = useMemo(() => locais.filter((l) => matchesSearch(l, search)), [locais, search]);
  const groups = useMemo(() => groupByAccount(shown), [shown]);
  const totalPerAccount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of locais) m.set(l.contaGoogle, (m.get(l.contaGoogle) ?? 0) + 1);
    return m;
  }, [locais]);
  const changed = markedItems.size !== base.size || [...markedItems].some((id) => !base.has(id));
  const filtering = search.trim().length > 0;

  function mark(ids: readonly string[], enable: boolean) {
    setMarked((current) => {
      const newItem = new Set(current);
      for (const id of ids) {
        if (enable) newItem.add(id);
        else newItem.delete(id);
      }
      return newItem;
    });
    setNotice(null);
  }

  function onSave() {
    start(async () => {
      const r = await save([...markedItems]);
      if (r.ok) {
        setBase(new Set(markedItems));
        setNotice({ tipo: "ok", texto: t("saved", { n: r.usedItems ?? markedItems.size }) });
      } else setNotice({ tipo: "erro", texto: r.codigo === "papel" ? t("ownerOnly") : t("errorGeneric") });
    });
  }

  function onUpdate() {
    start(async () => {
      const r = await update();
      if (r.ok) {
        setNotice({ tipo: "ok", texto: `${t("refreshed", { total: r.total ?? 0 })}${r.withError ? ` ${t("partialError", { n: r.withError })}` : ""}` });
      } else setNotice({ tipo: "erro", texto: r.codigo === "espere" ? t("refreshWait") : t("refreshFailed") });
    });
  }

  return (
    <div className="biz-oml" data-businesses="picker">
      {primeiraVez ? (
        <p className="oml-notice" data-businesses="first-time">
          {t("firstTime")}
        </p>
      ) : null}

      <div className="oml-row biz-oml-top">
        <label className="oml-lb biz-oml-search">
          {t("searchLabel")}
          <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("searchPlaceholder")} autoComplete="off" />
        </label>
        <p className="oml-s biz-oml-summary" data-businesses="summary">
          {t("summary", { used: markedItems.size, total: locais.length })}
        </p>
        {podeEditar ? (
          <div className="oml-row biz-oml-actions-top">
            <button type="button" className="oml-btn3 oml-sm" onClick={() => mark(shown.map((l) => l.id), true)} disabled={shown.length === 0}>
              {filtering ? t("markShown", { n: shown.length }) : t("markAll")}
            </button>
            <button type="button" className="oml-btn3 oml-sm" onClick={() => mark(shown.map((l) => l.id), false)} disabled={shown.length === 0}>
              {filtering ? t("clearShown", { n: shown.length }) : t("clearAll")}
            </button>
          </div>
        ) : null}
      </div>

      {groups.length === 0 ? <p className="oml-s biz-oml-on-navy">{t("emptySearch")}</p> : null}

      {groups.map((g) => {
        const ids = g.locais.map((l) => l.id);
        const usedInGroup = g.locais.filter((l) => markedItems.has(l.id)).length;
        const all = usedInGroup === ids.length;
        const titleId = `emp-g-${g.id.replace(/\W/g, "")}`;
        return (
          <section key={g.id} className="oml-card biz-oml-group" aria-labelledby={titleId} data-account={g.id}>
            <div className="oml-row oml-sp">
              <div className="oml-col biz-oml-group-text">
                <h2 className="oml-h3 biz-oml-group-name" id={titleId}>
                  {g.nome} · {t(`type.${g.tipo}`)}
                </h2>
                <span className="oml-s oml-mono">{t("groupCount", { used: usedInGroup, total: totalPerAccount.get(g.id) ?? ids.length })}</span>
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
                    <label className="biz-oml-line">
                      <input type="checkbox" checked={markedItems.has(l.id)} disabled={!podeEditar} onChange={(e) => mark([l.id], e.target.checked)} />
                      <span className="biz-oml-line-text">
                        <strong>{l.title}</strong>
                        <small className="oml-s">{sub}</small>
                      </span>
                      {rating ? <span className="oml-tag biz-oml-rating">{rating}</span> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <footer className="oml-tile oml-action-bar oml-sticky">
        <p className="oml-s biz-oml-footer-text">
          <strong className="biz-oml-count">{t("selectedCount", { n: markedItems.size })}</strong>
          {listedAt ? <> · {t("readAt", { date: listedAt })}</> : null}
        </p>
        {podeEditar ? (
          <div className="oml-row biz-oml-footer-actions">
            <button type="button" className="oml-btn2" onClick={onUpdate} disabled={pending}>
              {pending ? t("refreshing") : t("refresh")}
            </button>
            <button type="button" className="oml-btn" onClick={onSave} disabled={pending || !changed}>
              {pending ? t("saving") : t("save")}
            </button>
          </div>
        ) : null}
      </footer>
      {notice ? (
        <p role="status" className={`biz-oml-status ${notice.tipo === "ok" ? "oml-ok" : "oml-bad"}`} data-type={notice.tipo}>
          {notice.texto}
          {notice.tipo === "ok" && base.size > 0 && !changed ? (
            <>
              {" · "}
              <Link href="/app/profile">{t("seeProfile")}</Link>
            </>
          ) : null}
        </p>
      ) : null}
      {!podeEditar ? <p className="oml-s biz-oml-on-navy">{t("ownerOnly")}</p> : null}
    </div>
  );
}
