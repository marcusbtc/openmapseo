"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { KeywordSuggestions, type SuggestConfig } from "@/features/keyword-suggestions/chips";

import { clusterKeywordListAction, deleteKeywordListAction, keywordListVolumeAction, updateKeywordListAction, type ListAnswer } from "./actions";
import type { Cluster, Intent } from "./cluster";
import type { KeywordItem } from "./model";

export type ListTexts = Readonly<Record<string, string>> & { intents: Readonly<Record<Intent, string>>; errors: Readonly<Record<string, string>> };

export type EditorList = { id: string; name: string; profileId: string | null; items: KeywordItem[]; city: string | null; aiClusters: { clusters: Cluster[]; builtAt: string } | null };


const INTENT_ATTR: Record<Intent, string> = { urgent: "urgent", price: "price", best: "best", info: "info", local: "local", general: "general" };

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

const newKey = () => `k${crypto.randomUUID().replace(/-/g, "")}`;

export function ListEditor({
  list,
  freeClusters,
  profiles,
  t,
  locale,
  canWrite,
  aiPrice,
  volumePrice,
  suggest,
  itemsMax,
}: {
  list: EditorList;
  freeClusters: Cluster[];
  profiles: ReadonlyArray<{ id: string; label: string }>;
  t: ListTexts;
  locale: string;
  canWrite: boolean;
  aiPrice: string | null;
  volumePrice: string | null;
  suggest: SuggestConfig | null;
  itemsMax: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(list.name);
  const [profileId, setProfileId] = useState(list.profileId ?? "");
  const [paste, setPaste] = useState("");
  const [view, setView] = useState<"free" | "ai">(list.aiClusters ? "ai" : "free");
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const nf = new Intl.NumberFormat(locale);
  const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const clusters = view === "ai" && list.aiClusters ? list.aiClusters.clusters : freeClusters;
  const groupOf = new Map(clusters.flatMap((c) => c.keywords.map((k) => [k, c.name || t.clusterOther] as const)));
  const keywords = list.items.map((i) => i.keyword);
  const errorText = (code: string) => t.errors[code] ?? t.errors.failed!;

  function run(task: () => Promise<ListAnswer>, done: (answer: Extract<ListAnswer, { ok: true }>) => string) {
    setStatus(null);
    start(async () => {
      const answer = await task().catch((): ListAnswer => ({ ok: false, code: "failed" }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: errorText(answer.code) });
        return;
      }
      setStatus({ tone: "ok", text: done(answer) });
      router.refresh();
    });
  }

  const addOne = (keyword: string) =>
    keywords.some((k) => k.toLocaleLowerCase() === keyword.toLocaleLowerCase())
      ? run(() => updateKeywordListAction(list.id, { remove: [keyword] }), () => fill(t.removed, { keyword }))
      : run(() => updateKeywordListAction(list.id, { items: [{ keyword, volume: null, cpc: null }] }), (a) => fill(t.added, { added: a.added, skipped: a.skipped }));

  return (
    <div className="oml-col kl-editor" data-keyword-list={list.id}>
      <section className="oml-card oml-col" aria-labelledby="kl-name">
        <div className="oml-row oml-sp">
          <h2 id="kl-name" className="oml-h2">
            {list.name}
          </h2>
          <div className="oml-row kl-use">
            <Link className="oml-btn3 oml-sm" href={`/app/grid?list=${encodeURIComponent(list.id)}`} data-keyword-list-grid="">
              {t.useGrid}
            </Link>
            <Link className="oml-btn3 oml-sm" href={`/app/campaigns/new?list=${encodeURIComponent(list.id)}`} data-keyword-list-campaign="">
              {t.useCampaign}
            </Link>
            <a className="oml-btn3 oml-sm" href={`/app/keyword-lists/${encodeURIComponent(list.id)}/csv?groups=${view}`} data-keyword-list-csv="">
              {t.exportCsv}
            </a>
          </div>
        </div>
        {canWrite ? (
          <form
            className="kl-fields"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => updateKeywordListAction(list.id, { name, profileId: profileId || null }), () => t.saved);
            }}
          >
            <label className="oml-lb">
              {t.name}
              <input className="oml-in" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required disabled={pending} />
            </label>
            <label className="oml-lb">
              {t.profile}
              <select className="oml-in" value={profileId} onChange={(e) => setProfileId(e.target.value)} disabled={pending}>
                <option value="">{t.profileNone}</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="oml-row kl-actions">
              <button type="submit" className="oml-btn2 oml-sm" disabled={pending}>
                {t.saveDetails}
              </button>
              <button
                type="button"
                className="oml-btn3 oml-sm"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(fill(t.deleteConfirm, { name: list.name }))) return;
                  start(async () => {
                    const answer = await deleteKeywordListAction(list.id).catch((): ListAnswer => ({ ok: false, code: "failed" }));
                    if (!answer.ok) {
                      setStatus({ tone: "bad", text: errorText(answer.code) });
                      return;
                    }
                    router.push("/app/keyword-lists");
                    router.refresh();
                  });
                }}
                data-keyword-list-delete=""
              >
                {t.deleteList}
              </button>
            </div>
          </form>
        ) : null}
        {status ? (
          <p className="oml-notice oml-inline" data-tone={status.tone} role="status">
            {status.text}
          </p>
        ) : null}
      </section>

      {canWrite ? (
        <section className="oml-card oml-col" aria-labelledby="kl-add">
          <h2 id="kl-add" className="oml-h3">
            {t.addTitle}
          </h2>
          <form
            className="oml-col"
            onSubmit={(event) => {
              event.preventDefault();
              run(
                () => updateKeywordListAction(list.id, { paste }),
                (a) => {
                  setPaste("");
                  return fill(t.added, { added: a.added, skipped: a.skipped });
                },
              );
            }}
          >
            <label className="oml-lb">
              {t.paste}
              <textarea className="oml-in kl-paste" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} disabled={pending} data-keyword-list-paste="" />
              <span className="oml-hint">{fill(t.pasteHint, { max: itemsMax })}</span>
            </label>
            <div className="oml-row">
              <button type="submit" className="oml-btn" disabled={pending || !paste.trim()} data-keyword-list-add="">
                {pending ? t.working : t.add}
              </button>
            </div>
          </form>
          {suggest ? <KeywordSuggestions config={suggest} picked={keywords} onPick={addOne} disabled={pending} /> : null}
        </section>
      ) : null}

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
              <button type="button" className="oml-btn2 oml-sm" disabled={pending || list.items.length < 2} onClick={() => run(() => clusterKeywordListAction(list.id, newKey()), (a) => {
                    setView("ai");
                    return fill(t.groupedAi, { credits: a.charged ?? 0 });
                  })} data-keyword-list-ai="">
                {aiPrice}
              </button>
            ) : null}
            {volumePrice ? (
              <button type="button" className="oml-btn2 oml-sm" disabled={pending || list.items.length === 0} onClick={() => run(() => keywordListVolumeAction(list.id, newKey()), (a) => fill(t.volumeAdded, { credits: a.charged ?? 0 }))} data-keyword-list-volume="">
                {volumePrice}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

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
    </div>
  );
}
