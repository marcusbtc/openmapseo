"use client";

import { clusterKeywordListAction, keywordListVolumeAction } from "./actions";
import type { Intent } from "./cluster";
import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

const INTENT_ATTR: Record<Intent, string> = { urgent: "urgent", price: "price", best: "best", info: "info", local: "local", general: "general" };

const newKey = () => `k${crypto.randomUUID().replace(/-/g, "")}`;

export function ListGroups({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, businessId, t, locale, canWrite, aiPrice, volumePrice } = setup;
  const { pending, view, setView, clusters, run } = editor;
  const nf = new Intl.NumberFormat(locale);

  return (
    <section className="oml-card oml-col" aria-labelledby="kl-groups">
      <div className="oml-row oml-sp">
        <h2 id="kl-groups" className="oml-h3">
          {t.clustersTitle}
        </h2>
        {list.aiClusters ? (
          <div className="oml-seg" role="group" aria-label={t.clustersTitle}>
            <button type="button" aria-pressed={view === "free"} onClick={() => setView("free")}>
              {t.clustersFree}
            </button>
            <button type="button" aria-pressed={view === "ai"} onClick={() => setView("ai")}>
              {t.clustersAi}
            </button>
          </div>
        ) : null}
      </div>
      <p className="oml-s">{view === "ai" && list.aiClusters ? fill(t.aiBuilt, { date: list.aiClusters.builtAt }) : t.clustersFreeHint}</p>
      {clusters.length === 0 ? (
        <p className="oml-s">{t.clustersEmpty}</p>
      ) : (
        <ul className="kl-groups" data-keyword-list-groups={view}>
          {clusters.map((c) => (
            <li key={`${c.name}-${c.keywords[0]}`} className="oml-tile kl-group" data-intent={INTENT_ATTR[c.intent]}>
              <div className="oml-row oml-sp">
                <strong>{c.name || t.clusterOther}</strong>
                <span className="oml-tag">{t.intents[c.intent]}</span>
              </div>
              <p className="oml-s">{fill(t.groupSize, { n: c.keywords.length, volume: nf.format(c.volume) })}</p>
              <p className="oml-s kl-group-words">{c.keywords.join(" · ")}</p>
            </li>
          ))}
        </ul>
      )}
      {canWrite && (aiPrice || volumePrice) ? (
        <div className="oml-row">
          {aiPrice ? (
            <button type="button" className="oml-btn2 oml-sm" disabled={pending || list.items.length < 2} onClick={() => run(() => clusterKeywordListAction(list.id, businessId, newKey()), (a) => {
                  setView("ai");
                  return fill(t.groupedAi, { credits: a.charged ?? 0 });
                })} data-keyword-list-ai="">
              {aiPrice}
            </button>
          ) : null}
          {volumePrice ? (
            <button type="button" className="oml-btn2 oml-sm" disabled={pending || list.items.length === 0} onClick={() => run(() => keywordListVolumeAction(list.id, businessId, newKey()), (a) => fill(t.volumeAdded, { credits: a.charged ?? 0 }))} data-keyword-list-volume="">
              {volumePrice}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
