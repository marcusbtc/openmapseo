"use client";

import { updateKeywordListAction } from "./actions";
import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListWords({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, t, locale, canWrite } = setup;
  const { pending, clusters, run } = editor;
  const nf = new Intl.NumberFormat(locale);
  const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const groupOf = new Map(clusters.flatMap((c) => c.keywords.map((k) => [k, c.name || t.clusterOther] as const)));

  return (
    <section className="oml-card" aria-labelledby="kl-words">
      <h2 id="kl-words" className="oml-h3">
        {fill(t.wordsTitle, { n: list.items.length })}
      </h2>
      {list.items.length === 0 ? (
        <p className="oml-s">{t.wordsEmpty}</p>
      ) : (
        <div className="oml-t-scroll">
          <table className="oml-t oml-t-rowhead oml-t-open kl-table">
            <thead>
              <tr>
                <th scope="col">{t.colKeyword}</th>
                <th scope="col" className="oml-t-num">
                  {t.colVolume}
                </th>
                <th scope="col" className="oml-t-num">
                  {t.colCpc}
                </th>
                <th scope="col">{t.colCluster}</th>
                {canWrite ? <th scope="col">{t.colRemove}</th> : null}
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.keyword} data-keyword={item.keyword}>
                  <th scope="row">{item.keyword}</th>
                  <td className="oml-mono oml-t-num">{item.volume === null ? t.unknown : item.volume === 0 ? t.volumeLow : nf.format(item.volume)}</td>
                  <td className="oml-mono oml-t-num">{item.cpc === null ? t.unknown : money.format(item.cpc)}</td>
                  <td>{groupOf.get(item.keyword) ?? ""}</td>
                  {canWrite ? (
                    <td>
                      <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => run(() => updateKeywordListAction(list.id, { remove: [item.keyword] }), () => fill(t.removed, { keyword: item.keyword }))} aria-label={fill(t.removeLabel, { keyword: item.keyword })}>
                        {t.remove}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.items.some((i) => i.volume !== null) ? <p className="oml-hint">{t.volumeSource}</p> : null}
    </section>
  );
}
