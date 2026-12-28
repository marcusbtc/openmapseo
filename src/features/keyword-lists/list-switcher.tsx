"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import type { ListLink } from "./list-setup";
import { useWork } from "@/ui/state/use-work";

const NEW_LIST = "new";

export function ListSwitcher({ lists, openId, onNew }: { lists: ListLink[]; openId: string | null; onNew: (() => void) | null }) {
  const t = useTranslations("app.keywordLists");
  const router = useRouter();
  const [moving, start] = useWork();

  function choose(value: string) {
    if (value === NEW_LIST) {
      onNew?.();
      return;
    }
    const wanted = lists.find((list) => list.id === value);
    if (wanted) start(() => router.push(wanted.href));
  }

  return (
    <select className="oml-in oml-in-s kl-switcher" aria-label={t("listsTitle")} aria-busy={moving} value={openId ?? ""} onChange={(event) => choose(event.target.value)} data-keyword-list-switcher="">
      {openId ? null : (
        <option value="" disabled>
          {t("listsTitle")}
        </option>
      )}
      {lists.map((list) => (
        <option key={list.id} value={list.id} data-keyword-list-link={list.id}>
          {t("listOption", { name: list.name, n: list.count })}
        </option>
      ))}
      {onNew ? <option value={NEW_LIST}>{t("newOption")}</option> : null}
    </select>
  );
}
