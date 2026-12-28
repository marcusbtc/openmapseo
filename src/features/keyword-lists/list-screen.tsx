"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { BusinessSelect } from "@/features/businesses/business-select";
import { DEFAULT_SIZE } from "@/features/grid/model";
import { DEFAULT_SPACING, spacingKm } from "@/features/grid/lattice";
import { useMapReading } from "@/features/home/use-map-reading";
import { PageHeader } from "@/ui/app/page-header";

import { AddWords } from "./add-words";
import { ListOptions } from "./list-options";
import type { ListSetup } from "./list-setup";
import { ListSwitcher } from "./list-switcher";
import { NewList } from "./new-list";
import { listNumbers, openWord, shownWords, type WordChoice } from "./overview";
import { useListEditor } from "./use-list-editor";
import { WordList } from "./word-list";
import { OpenMap, WordMap } from "./word-map";

const TOPBAR_HEIGHT = 52;
const EVERY_WORD: WordChoice = { filter: "all", topic: null, search: "" };

export function ListScreen({ setup }: { setup: ListSetup }) {
  const t = useTranslations("app.keywordLists");
  const { list, lists, businessId, canWrite } = setup;
  const editor = useListEditor(list, businessId);
  const { panel, setPanel, togglePanel, status } = editor;
  return (
    <div className="kl-screen" data-keyword-list={list.id}>
      <PageHeader title={t("title")} lede={<Summary setup={setup} />}>
        <BusinessSelect />
        <ListSwitcher lists={lists} openId={list.id} onNew={canWrite ? () => setPanel("new") : null} />
        {canWrite && list.items.length ? (
          <button type="button" className="oml-btn2" aria-expanded={panel === "add"} onClick={() => togglePanel("add")} data-keyword-list-open-add="">
            {t("add")}
          </button>
        ) : null}
        <button type="button" className="oml-btn3" aria-expanded={panel === "options"} onClick={() => togglePanel("options")} data-keyword-list-options="">
          {t("options")}
        </button>
      </PageHeader>
      {panel === "options" ? <ListOptions setup={setup} editor={editor} /> : null}
      {status ? (
        <p className="oml-notice" data-tone={status.tone} role="status">
          {status.text}
        </p>
      ) : null}
      {panel === "new" ? <NewList setup={setup} onCancel={() => setPanel(null)} /> : <Board setup={setup} editor={editor} />}
    </div>
  );
}

function Summary({ setup }: { setup: ListSetup }) {
  const t = useTranslations("app.keywordLists");
  const locale = useLocale();
  const { words, searches, measured, inTop3 } = listNumbers(setup.list.items, setup.list.positions);
  if (!words) return t("lede");
  const place = measured ? t("summaryMeasured", { inTop3, measured }) : t("summaryUnmeasured", { words });
  return searches ? `${place} ${t("summarySearches", { searches: new Intl.NumberFormat(locale).format(searches) })}` : place;
}

function Source({ country }: { country: string | null }) {
  const t = useTranslations("app.keywordLists");
  const locale = useLocale();
  const searches = country ? t("sourceCountry", { country: new Intl.DisplayNames(locale, { type: "region" }).of(country) ?? country }) : t("sourceCity");
  return (
    <p className="oml-s">
      {t("source")} {searches}
    </p>
  );
}

function Board({ setup, editor }: { setup: ListSetup; editor: ReturnType<typeof useListEditor> }) {
  const t = useTranslations("app.keywordLists");
  const { list, place, businessId, canWrite } = setup;
  const [choice, setChoice] = useState(EVERY_WORD);
  const [chosen, setChosen] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const { read, reading, problem } = useMapReading({ businessId: businessId ?? "", size: DEFAULT_SIZE, spacingKm: spacingKm(DEFAULT_SPACING) });
  const map = useRef<HTMLDivElement>(null);
  const topic = list.topics.find((group) => group.name === choice.topic?.name) ?? null;
  const shown = shownWords(list.items, list.positions, { ...choice, topic });
  const open = openWord(shown, list.positions, chosen);
  const adding = canWrite && (editor.panel === "add" || !list.items.length);

  function openOnMap(keyword: string) {
    setChosen(keyword);
    if (map.current && map.current.getBoundingClientRect().top < TOPBAR_HEIGHT) map.current.scrollIntoView({ block: "start" });
  }

  if (!canWrite && !list.items.length) return <p className="oml-empty oml-p">{t("wordsEmpty")}</p>;
  return (
    <>
      <div className="kl-board">
        {adding ? (
          <AddWords setup={setup} kind={list.items.length ? "add" : "first"} known={list.items.map((item) => item.keyword)} pending={editor.pending} onSave={editor.add} onCancel={list.items.length ? () => editor.setPanel(null) : undefined} />
        ) : (
          <WordList setup={setup} editor={editor} shown={shown} open={open} choice={{ ...choice, topic }} onChoice={(change) => setChoice({ ...choice, ...change })} onOpen={openOnMap} />
        )}
        <div className="kl-side" ref={map}>
          {open && !adding ? (
            <WordMap
              item={open}
              setup={setup}
              reading={{
                read: () => {
                  setChosen(open.keyword);
                  setAsked(open.keyword);
                  read(open.keyword);
                },
                busy: reading,
                reading: reading && asked === open.keyword,
                problem: asked === open.keyword ? problem : null,
              }}
            />
          ) : (
            <OpenMap place={place} title={t("mapHintTitle")} text={t("mapHint")} />
          )}
        </div>
      </div>
      {adding ? null : <Source country={list.country} />}
    </>
  );
}
