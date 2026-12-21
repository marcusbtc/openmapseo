"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { createKeywordListAction, updateKeywordListAction, type ListAnswer } from "./actions";

export type SaveTexts = { label: string; newList: string; save: string; saving: string; saved: string; open: string; errors: Readonly<Record<string, string>> };

export type SaveConfig = { lists: ReadonlyArray<{ id: string; name: string }>; newName: string; texts: SaveTexts };

const NEW = "new";

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

export function SaveToList({ config, items }: { config: SaveConfig; items: ReadonlyArray<{ keyword: string; volume: number | null }> }) {
  const t = config.texts;
  const [target, setTarget] = useState(config.lists[0]?.id ?? NEW);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = items.map((i) => ({ keyword: i.keyword, volume: i.volume, cpc: null }));
  return (
    <form
      className="oml-row ksave"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        setDone(null);
        start(async () => {
          const answer: ListAnswer = await (target === NEW ? createKeywordListAction({ name: config.newName, items: rows }) : updateKeywordListAction(target, { items: rows })).catch(() => ({ ok: false, code: "failed" }));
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
          {config.lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          <option value={NEW}>{fill(t.newList, { name: config.newName })}</option>
        </select>
      </label>
      <button type="submit" className="oml-btn2" disabled={pending || rows.length === 0}>
        {pending ? t.saving : fill(t.save, { n: rows.length })}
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
