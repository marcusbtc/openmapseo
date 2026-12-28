"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useMemo, useState } from "react";

import type { BusinessesResult } from "@/features/businesses/actions";
import { BrandLogo, NETWORK_BRANDS } from "@/features/connections/brands";
import { groupByAccount, matchesSearch, type ListedLocation } from "@/platform/google-business/locations-selection";
import { useWork } from "@/ui/state/use-work";

import { AccountSection } from "./account-section";

type Notice = { type: "ok" | "erro"; text: string };

export function BusinessPicker({
  locations,
  listedAt,
  canEdit,
  firstTime,
  listNotice,
  save,
}: {
  locations: ListedLocation[];
  listedAt: string | null;
  canEdit: boolean;
  firstTime: boolean;
  listNotice: Notice | null;
  save: (ids: string[]) => Promise<BusinessesResult>;
}) {
  const t = useTranslations("app.empresas");
  const initial = useMemo(() => new Set(locations.filter((l) => l.selected).map((l) => l.id)), [locations]);
  const [rawMarked, setMarked] = useState<ReadonlySet<string>>(initial);
  const [rawBase, setBase] = useState<ReadonlySet<string>>(initial);
  const currentIds = useMemo(() => new Set(locations.map((l) => l.id)), [locations]);
  const markedItems = useMemo(() => new Set([...rawMarked].filter((id) => currentIds.has(id))), [rawMarked, currentIds]);
  const base = useMemo(() => new Set([...rawBase].filter((id) => currentIds.has(id))), [rawBase, currentIds]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice | null>(listNotice);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useWork();

  const shown = useMemo(() => locations.filter((l) => matchesSearch(l, search)), [locations, search]);
  const groups = useMemo(() => groupByAccount(shown), [shown]);
  const totalPerAccount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of locations) m.set(l.googleAccount, (m.get(l.googleAccount) ?? 0) + 1);
    return m;
  }, [locations]);
  const changed = markedItems.size !== base.size || [...markedItems].some((id) => !base.has(id));
  const settled = saved && base.size > 0 && !changed;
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
        setSaved(true);
        setNotice({ type: "ok", text: t("saved", { n: r.usedItems ?? markedItems.size }) });
      } else setNotice({ type: "erro", text: r.code === "papel" ? t("ownerOnly") : t("errorGeneric") });
    });
  }

  return (
    <div className="biz-oml" data-businesses="picker">
      {firstTime ? (
        <section className="biz-oml-first" aria-labelledby="biz-first" data-businesses="first-time">
          <span className="biz-oml-first-logo">
            <BrandLogo brand={NETWORK_BRANDS.GOOGLE_BUSINESS} size={26} />
          </span>
          <span className="biz-oml-first-text">
            <h2 id="biz-first">{t(settled ? "firstDone" : "firstTitle")}</h2>
            <span>{settled ? notice?.text : t("firstTime")}</span>
          </span>
        </section>
      ) : null}

      <div className="oml-row biz-oml-top">
        <label className="oml-lb biz-oml-search">
          {t("searchLabel")}
          <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("searchPlaceholder")} autoComplete="off" />
        </label>
        <p className="oml-s biz-oml-summary" data-businesses="summary">
          {t("summary", { used: markedItems.size, total: locations.length })}
        </p>
        {canEdit ? (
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

      {groups.map((g) => (
        <AccountSection key={g.id} group={g} total={totalPerAccount.get(g.id)} markedItems={markedItems} canEdit={canEdit} mark={mark} />
      ))}

      <footer className="oml-tile oml-action-bar oml-sticky">
        <p className="oml-s biz-oml-footer-text">
          <strong className="biz-oml-count" role="status">
            {settled ? notice?.text : t("selectedCount", { n: markedItems.size })}
          </strong>
          {listedAt ? <> · {t("readAt", { date: listedAt })}</> : null}
        </p>
        {canEdit ? (
          <div className="oml-row biz-oml-footer-actions">
            {settled ? (
              <Link className="oml-btn" href="/app" ref={(link) => link?.focus({ preventScroll: true })}>
                {t("nextMap")}
              </Link>
            ) : (
              <button type="button" className="oml-btn" onClick={onSave} disabled={pending || !changed} aria-busy={pending}>
                {pending ? t("saving") : t("save")}
              </button>
            )}
          </div>
        ) : null}
      </footer>
      {notice && !settled ? (
        <p role="status" className={`biz-oml-status ${notice.type === "ok" ? "oml-ok" : "oml-bad"}`} data-type={notice.type}>
          {notice.text}
        </p>
      ) : null}
      {!canEdit ? <p className="oml-s biz-oml-on-navy">{t("ownerOnly")}</p> : null}
    </div>
  );
}
