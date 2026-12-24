"use client";

import { useMemo, useState } from "react";

import { AppIcon } from "@/ui/app/icons";

import { fill, type ListEditorSetup } from "./list-editor-setup";
import { wordCount } from "./list-header";
import { bySearches, matching, wordGroups, type WordGroup } from "./overview";
import type { ListEditorState, WordsView } from "./use-list-editor";
import { WordRow } from "./word-row";

const SEARCH_FROM = 12;

export function ListWords({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, freeClusters, t, locale, businessId } = setup;
  const { view } = editor;
  const [search, setSearch] = useState("");
  const groups = useMemo(() => shownGroups(list, freeClusters, view, search), [list, freeClusters, view, search]);
  const highest = Math.max(1, ...list.items.map((item) => item.volume ?? 0));
  const withClick = list.items.some((item) => item.cpc !== null);
  const nf = new Intl.NumberFormat(locale);
  const columns = 2 + (businessId ? 1 : 0) + (withClick ? 1 : 0) + (setup.canWrite ? 1 : 0);

  return (
    <section className="oml-card" aria-labelledby="kl-words">
      <div className="oml-row oml-sp">
        <h3 id="kl-words" className="oml-h2">
          {t.wordsTitle}
        </h3>
        <WordsViews setup={setup} editor={editor} />
      </div>
      <WordTools setup={setup} editor={editor} search={search} onSearch={setSearch} />
      {groups.length === 0 ? (
        <p className="oml-p">{t.noMatch}</p>
      ) : (
        <div className="oml-t-scroll">
          <table className="oml-t oml-t-rowhead oml-t-open oml-t-stack oml-t-stack-3 kl-table" data-keyword-list-view={view}>
            <thead>
              <tr>
                <th scope="col">{t.colKeyword}</th>
                <th scope="col">{t.colVolume}</th>
                {businessId ? <th scope="col">{t.colPosition}</th> : null}
                {withClick ? <th scope="col">{t.colClick}</th> : null}
                {setup.canWrite ? (
                  <th scope="col">
                    <span className="kl-sr">{t.colRemove}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={`${group.name}-${group.items[0]!.keyword}`} data-keyword-group={view === "all" ? undefined : group.name}>
                {view === "all" ? null : (
                  <tr className="kl-group">
                    <th scope="rowgroup" colSpan={columns}>
                      <span className="oml-h3 kl-group-name">{group.name || t.clusterOther}</span>
                      <span className="oml-s">{[wordCount(t, group.items.length), group.searches ? fill(t.groupSearches!, { volume: nf.format(group.searches) }) : ""].filter(Boolean).join(" · ")}</span>
                    </th>
                  </tr>
                )}
                {group.items.map((item) => (
                  <WordRow key={item.keyword} item={item} setup={setup} editor={editor} highest={highest} withClick={withClick} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="oml-s">{[businessId ? t.positionSource : "", list.items.some((item) => item.volume !== null) ? t.volumeSource : ""].filter(Boolean).join(" ")}</p>
    </section>
  );
}

function shownGroups(list: ListEditorSetup["list"], freeClusters: ListEditorSetup["freeClusters"], view: WordsView, search: string): WordGroup[] {
  const items = matching(list.items, search);
  if (view === "all") return items.length ? [{ name: "", items: bySearches(items), searches: 0 }] : [];
  return view === "ai" && list.aiClusters ? wordGroups(items, list.aiClusters, false) : wordGroups(items, freeClusters, true);
}

function WordsViews({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, t } = setup;
  const views: Array<[WordsView, string]> = [["free", t.viewTopic!], ...(list.aiClusters ? [["ai", t.viewAi!] as [WordsView, string]] : []), ["all", t.viewSearches!]];
  return (
    <div className="oml-seg" role="group" aria-label={t.viewLabel}>
      {views.map(([view, label]) => (
        <button key={view} type="button" aria-pressed={editor.view === view} onClick={() => editor.setView(view)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function WordTools({ setup, editor, search, onSearch }: { setup: ListEditorSetup; editor: ListEditorState; search: string; onSearch: (text: string) => void }) {
  const { list, t, canWrite, aiGroups, volume, step } = setup;
  const canSearch = list.items.length >= SEARCH_FROM;
  const canGroup = canWrite && aiGroups && !list.aiClusters && list.items.length > 1;
  const canRead = canWrite && volume && step?.action !== "volume";
  if (!canSearch && !canGroup && !canRead) return null;
  return (
    <div className="oml-row oml-sp">
      {canSearch ? <input className="oml-in kl-search" type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder={t.search} aria-label={t.search} autoComplete="off" /> : null}
      <div className="oml-row kl-tools">
        {canGroup ? (
          <button type="button" className="oml-btn3 oml-sm" disabled={editor.pending} onClick={editor.groupWithAi} data-keyword-list-ai="">
            <AppIcon name="sparkles" size={16} />
            {aiGroups.label}
          </button>
        ) : null}
        {canRead ? (
          <button type="button" className="oml-btn3 oml-sm" disabled={editor.pending} onClick={editor.readVolume} data-keyword-list-volume="">
            <AppIcon name="repeat" size={16} />
            {volume.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
