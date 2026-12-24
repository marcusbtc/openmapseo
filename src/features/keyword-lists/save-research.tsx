"use client";

import { useState, useTransition } from "react";

import Link from "@/ui/app/link";

import { createKeywordListAction, updateKeywordListAction, type ListAnswer } from "./actions";

export type SaveTexts = { label: string; newList: string; save: string; saving: string; saved: string; open: string; errors: Readonly<Record<string, string>> };

type SaveTarget = { id: string; name: string; profileId: string | null };

export type SaveConfig = { lists: ReadonlyArray<SaveTarget>; profileId: string | null; country: string | null; newName: string; texts: SaveTexts };

type SaveRow = { keyword: string; volume: number | null; cpc: number | null };

const NEW = "new";

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

function openBusinessFirst(config: SaveConfig): SaveTarget[] {
  const own = config.profileId ? config.lists.filter((l) => l.profileId === config.profileId) : [];
  return [...own, ...config.lists.filter((l) => !own.includes(l))];
}

function firstTarget(config: SaveConfig): string {
  const first = config.profileId ? config.lists.find((l) => l.profileId === config.profileId) : config.lists[0];
  return first?.id ?? NEW;
}

export function saveResearch(target: string, config: SaveConfig, items: ReadonlyArray<SaveRow>): Promise<ListAnswer> {
  const rows = items.map((i) => ({ keyword: i.keyword, volume: i.volume, cpc: i.cpc }));
  return target === NEW ? createKeywordListAction({ name: config.newName, profileId: config.profileId, country: config.country, items: rows }) : updateKeywordListAction(target, { items: rows });
}

export function SaveToList({ config, items }: { config: SaveConfig; items: ReadonlyArray<SaveRow> }) {
  const t = config.texts;
  const lists = openBusinessFirst(config);
  const [target, setTarget] = useState(() => firstTarget(config));
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="oml-row ksave"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        setDone(null);
        start(async () => {
          const answer: ListAnswer = await saveResearch(target, config, items).catch(() => ({ ok: false, code: "failed" }));
          if (!answer.ok) {
            setError(t.errors[answer.code] ?? t.errors.failed ?? "");
            return;
          }
          const name = target === NEW ? config.newName : (config.lists.find((l) => l.id === target)?.name ?? "");
          setDone({ id: answer.id, text: fill(t.saved, { n: answer.added, name }) });
        });
      }}
      data-keywords-save=""
    >
      <label className="oml-lb ksave-target">
        {t.label}
        <select className="oml-in" value={target} onChange={(e) => setTarget(e.target.value)} disabled={pending}>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          <option value={NEW}>{fill(t.newList, { name: config.newName })}</option>
        </select>
      </label>
      <button type="submit" className="oml-btn2" disabled={pending || items.length === 0}>
        {pending ? t.saving : fill(t.save, { n: items.length })}
      </button>
      {done ? (
        <p className="oml-s" role="status">
          {done.text} <Link href={`/app/keyword-lists?list=${encodeURIComponent(done.id)}`}>{t.open}</Link>
        </p>
      ) : null}
      {error ? (
        <p className="oml-notice oml-inline" data-tone="bad" role="status">
          {error}
        </p>
      ) : null}
    </form>
  );
}
