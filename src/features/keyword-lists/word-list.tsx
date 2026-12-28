"use client";

import { useLocale, useTranslations } from "next-intl";

import { RANK_BAND_ATTR, rankBand } from "@/features/grid/model";
import { AppIcon } from "@/ui/app/icons";

import type { ListSetup } from "./list-setup";
import type { KeywordItem } from "./model";
import { filterCounts, positionOf, WORD_FILTERS, type WordChoice, type WordPosition } from "./overview";
import type { ListEditorState } from "./use-list-editor";

const SEARCH_FROM = 12;

type WordListProps = {
  setup: ListSetup;
  editor: ListEditorState;
  shown: KeywordItem[];
  open: KeywordItem | null;
  choice: WordChoice;
  onChoice: (change: Partial<WordChoice>) => void;
  onOpen: (keyword: string) => void;
};

export function WordList({ setup, editor, shown, open, choice, onChoice, onOpen }: WordListProps) {
  const t = useTranslations("app.keywordLists");
  const { list, businessId } = setup;
  const { items, topics, positions } = list;
  const counts = filterCounts(items, positions);
  return (
    <section className="oml-card oml-flush kl-words" aria-label={t("wordsTitle")}>
      {businessId ? (
        <div className="kl-filters" role="group" aria-label={t("filterLabel")}>
          {WORD_FILTERS.filter((filter) => filter === "all" || counts[filter]).map((filter) => (
            <button key={filter} type="button" aria-pressed={choice.filter === filter} onClick={() => onChoice({ filter })} data-filter={filter}>
              {t(`filter.${filter}`)} <span>{counts[filter]}</span>
            </button>
          ))}
        </div>
      ) : null}
      {topics.length || items.length >= SEARCH_FROM ? (
        <div className="kl-tools">
          {items.length >= SEARCH_FROM ? (
            <input className="oml-in oml-in-s kl-search" type="search" value={choice.search} onChange={(event) => onChoice({ search: event.target.value })} placeholder={t("search")} aria-label={t("search")} autoComplete="off" />
          ) : null}
          {topics.length ? (
            <select className="oml-in oml-in-s kl-topic" aria-label={t("topicLabel")} value={choice.topic ? topics.indexOf(choice.topic) : ""} onChange={(event) => onChoice({ topic: topics[Number(event.target.value || -1)] ?? null })}>
              <option value="">{t("topicAll")}</option>
              {topics.map((topic, index) => (
                <option key={topic.name} value={index}>
                  {t("topicOption", { name: topic.name || t("topicOther"), n: topic.items.length })}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
      <VolumeOffer setup={setup} editor={editor} />
      {shown.length ? (
        <ul className="kl-rows">
          {shown.map((item) => (
            <WordRow key={item.keyword} item={item} setup={setup} editor={editor} isOpen={item === open} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="oml-p kl-none">{t("noMatch")}</p>
      )}
    </section>
  );
}

function VolumeOffer({ setup, editor }: { setup: ListSetup; editor: ListEditorState }) {
  const t = useTranslations("app.keywordLists");
  const missing = setup.list.items.filter((item) => item.volume === null).length;
  if (!missing || !setup.canWrite || setup.volumeCredits === null) return null;
  return (
    <div className="kl-offer">
      <p className="oml-s">{t(missing === setup.list.items.length ? "volumeNone" : "volumeSome", { n: missing })}</p>
      <button type="button" className="oml-btn2 oml-sm" disabled={editor.pending} onClick={editor.readVolume} data-keyword-list-volume="">
        {editor.pending ? t("reading") : t("addVolume", { n: setup.volumeCredits })}
      </button>
    </div>
  );
}

type WordRowProps = { item: KeywordItem; setup: ListSetup; editor: ListEditorState; isOpen: boolean; onOpen: (keyword: string) => void };

function WordRow({ item, setup, editor, isOpen, onOpen }: WordRowProps) {
  const t = useTranslations("app.keywordLists");
  const locale = useLocale();
  const { businessId, canWrite, list } = setup;
  const position = positionOf(list.positions, item.keyword);
  const searches = item.volume === null ? t("volumeUnknown") : item.volume === 0 ? t("volumeLow") : t("searches", { n: new Intl.NumberFormat(locale).format(item.volume) });
  return (
    <li className="kl-row" data-open={isOpen ? "" : undefined} data-keyword={item.keyword}>
      <button type="button" className="kl-open" aria-current={isOpen ? "true" : undefined} onClick={() => onOpen(item.keyword)}>
        {businessId ? <RankMark position={position} /> : null}
        <span className="kl-word">
          <strong>{item.keyword}</strong>
          <span className="oml-s">{searches}</span>
        </span>
        {businessId ? <span className="kl-share">{position ? t("mapShare", { percent: position.top3Percent }) : t("notMeasured")}</span> : null}
      </button>
      {isOpen && canWrite ? (
        <button type="button" className="kl-remove" disabled={editor.pending} onClick={() => editor.remove(item.keyword)} aria-label={t("removeLabel", { keyword: item.keyword })} title={t("remove")}>
          <AppIcon name="close" size={16} />
        </button>
      ) : null}
    </li>
  );
}

function RankMark({ position }: { position: WordPosition | null }) {
  const t = useTranslations("app.keywordLists");
  if (!position) return <span className="kl-rank" data-band="open" aria-hidden="true" />;
  return (
    <span className="kl-rank" data-band={RANK_BAND_ATTR[rankBand(position.rank)]}>
      <span className="cx-only-reader">{t("average")}: </span>
      {position.rank ?? t("outside")}
    </span>
  );
}
