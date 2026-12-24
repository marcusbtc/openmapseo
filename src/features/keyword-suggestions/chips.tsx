"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { foldKey } from "@/features/keywords/types";

import { keywordIdeasAction, keywordSuggestionsAction, keywordVolumeAction } from "./actions";
import type { Suggestion, SuggestionSource } from "./model";

type DoneText = { free: string; charged: string };

export type SuggestTexts = {
  title: string;
  hint: string;
  empty: string;
  loading: string;
  searches: string;
  below: string;
  volume: string;
  volumeLow: string;
  sources: Record<SuggestionSource, string>;
  more: string;
  moreBusy: string;
  addVolume: string;
  addVolumeBusy: string;
  volumeDone: DoneText;
  ideasDone: DoneText;
  errors: Record<string, string>;
};

export type SuggestConfig = {
  profileId: string | null;
  initial: Suggestion[];
  texts: SuggestTexts;
  aiCredits: number | null;
  volumeCredits: number | null;
  locale: string;
  fixed?: boolean;
};

const SOURCE_ATTR: Record<SuggestionSource, string> = { category: "category", searchTerm: "search-term", service: "service", product: "product", tracked: "tracked", list: "list", ai: "ai" };

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

const newKey = () => `k${crypto.randomUUID().replace(/-/g, "")}`;

export function KeywordSuggestions({ config, picked, onPick, disabled = false }: { config: SuggestConfig; picked: readonly string[]; onPick: (keyword: string) => void; disabled?: boolean }) {
  const { texts: t, profileId, locale } = config;
  const [items, setItems] = useState<Suggestion[]>(config.initial);
  const [volumes, setVolumes] = useState<Map<string, number | null>>(new Map());
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [ideasPending, startIdeas] = useTransition();
  const [volumePending, startVolume] = useTransition();
  const shown = useRef(profileId);
  const nf = new Intl.NumberFormat(locale);
  const chosen = new Set(picked.map(foldKey));

  useEffect(() => {
    if (config.fixed || shown.current === profileId || !profileId) return;
    shown.current = profileId;
    setLoading(true);
    setStatus(null);
    setVolumes(new Map());
    keywordSuggestionsAction(profileId)
      .then((answer) => setItems(answer.ok ? answer.suggestions : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [profileId, config.fixed]);

  function moreIdeas() {
    if (!profileId) return;
    setStatus(null);
    startIdeas(async () => {
      const answer = await keywordIdeasAction(profileId, items.map((s) => s.keyword), newKey()).catch(() => ({ ok: false as const, code: "ai" as const }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: t.errors[answer.code] ?? t.errors.ai! });
        return;
      }
      const known = new Set(items.map((s) => foldKey(s.keyword)));
      setItems([...items, ...answer.ideas.filter((s) => !known.has(foldKey(s.keyword)))]);
      setStatus({ tone: "ok", text: fill(answer.charged ? t.ideasDone.charged : t.ideasDone.free, { n: answer.ideas.length }) });
    });
  }

  function addVolume() {
    setStatus(null);
    startVolume(async () => {
      const answer = await keywordVolumeAction(profileId, items.map((s) => s.keyword), newKey()).catch(() => ({ ok: false as const, code: "provider" as const }));
      if (!answer.ok) {
        setStatus({ tone: "bad", text: t.errors[answer.code] ?? t.errors.provider! });
        return;
      }
      setVolumes(new Map(answer.rows.map((row) => [foldKey(row.keyword), row.volume])));
      setStatus({ tone: "ok", text: answer.charged ? t.volumeDone.charged : t.volumeDone.free });
    });
  }

  const meta = (s: Suggestion) => {
    const key = foldKey(s.keyword);
    if (volumes.has(key)) {
      const v = volumes.get(key);
      return v ? fill(t.volume, { n: nf.format(v) }) : t.volumeLow;
    }
    if (s.searches !== null) return fill(t.searches, { n: nf.format(s.searches) });
    if (s.below !== null) return fill(t.below, { n: nf.format(s.below) });
    return t.sources[s.source];
  };

  return (
    <div className="ks" data-suggestions="">
      <p className="oml-s ks-title">
        <strong>{t.title}</strong> <span className="oml-hint">{t.hint}</span>
      </p>
      {loading ? (
        <p className="oml-s" role="status">
          {t.loading}
        </p>
      ) : items.length === 0 ? (
        <p className="oml-s" data-suggestions-empty="">
          {t.empty}
        </p>
      ) : (
        <ul className="ks-list">
          {items.map((s) => {
            const on = chosen.has(foldKey(s.keyword));
            return (
              <li key={s.keyword}>
                <button type="button" className="ks-chip" aria-pressed={on} disabled={disabled} onClick={() => onPick(s.keyword)} data-source={SOURCE_ATTR[s.source]} data-suggestion={s.keyword}>
                  <span className="ks-word">{s.keyword}</span>
                  <span className="ks-meta">{meta(s)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {profileId !== null && (config.aiCredits !== null || config.volumeCredits !== null) ? (
        <div className="oml-row ks-paid">
          {config.aiCredits !== null && !config.fixed ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={moreIdeas} disabled={disabled || ideasPending || loading} aria-busy={ideasPending} data-suggestions-ai="">
              {ideasPending ? t.moreBusy : fill(t.more, { n: config.aiCredits })}
            </button>
          ) : null}
          {config.volumeCredits !== null && items.length > 0 ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={addVolume} disabled={disabled || volumePending || loading} aria-busy={volumePending} data-suggestions-volume="">
              {volumePending ? t.addVolumeBusy : fill(t.addVolume, { n: config.volumeCredits })}
            </button>
          ) : null}
        </div>
      ) : null}
      {status ? (
        <p className="oml-notice oml-inline" data-tone={status.tone} role="status">
          {status.text}
        </p>
      ) : null}
    </div>
  );
}
