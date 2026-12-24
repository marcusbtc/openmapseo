"use client";

import { useTranslations } from "next-intl";

import { PageHeader } from "@/ui/app/page-header";

import type { BoardSetup } from "./list-setup";
import { ListSwitcher } from "./list-switcher";
import { NewList } from "./new-list";

export function NoList({ setup, missing }: { setup: BoardSetup; missing: boolean }) {
  const t = useTranslations("app.keywordLists");
  const { lists, canWrite } = setup;
  return (
    <>
      <PageHeader className="oml-head-plain" title={t("title")} lede={t("lede")}>
        {lists.length ? <ListSwitcher lists={lists} openId={null} onNew={null} /> : null}
      </PageHeader>
      {missing ? (
        <p className="oml-notice" role="status">
          {t("notFound")}
        </p>
      ) : null}
      {canWrite ? <NewList setup={setup} /> : <p className="oml-empty oml-p">{t(lists.length ? "pickList" : "listsEmpty")}</p>}
    </>
  );
}
