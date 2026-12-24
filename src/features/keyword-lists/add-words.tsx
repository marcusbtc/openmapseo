"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { KeywordSuggestions } from "@/features/keyword-suggestions/chips";
import { foldKey } from "@/features/keywords/types";

import type { BoardSetup } from "./list-setup";

type AddWordsProps = {
  setup: BoardSetup;
  kind: "first" | "new" | "add";
  known: readonly string[];
  pending: boolean;
  problem?: string | null;
  onSave: (paste: string, name: string) => void;
  onCancel?: () => void;
};

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

function withLine(text: string, keyword: string): string {
  const lines = linesOf(text);
  const kept = lines.filter((line) => foldKey(line) !== foldKey(keyword));
  return (kept.length === lines.length ? [...lines, keyword] : kept).join("\n");
}

export function AddWords({ setup, kind, known, pending, problem, onSave, onCancel }: AddWordsProps) {
  const t = useTranslations("app.keywordLists");
  const [name, setName] = useState(kind === "first" ? t("firstName") : "");
  const [paste, setPaste] = useState("");
  const title = useId();
  const { suggest, itemsMax } = setup;
  const added = new Set(known.map(foldKey));
  const pick = (keyword: string) => {
    if (!added.has(foldKey(keyword))) setPaste((text) => withLine(text, keyword));
  };
  return (
    <section className="oml-card kl-add" aria-labelledby={title}>
      <h2 id={title} className="oml-h2">
        {t(`addTitle.${kind}`)}
      </h2>
      <form
        className="oml-col"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(paste, name);
        }}
        aria-busy={pending}
        data-keyword-list-form={kind}
      >
        {kind === "new" ? (
          <label className="oml-lb">
            {t("name")}
            <input className="oml-in" value={name} onChange={(event) => setName(event.target.value)} placeholder={t("namePlaceholder")} maxLength={80} required disabled={pending} data-keyword-list-name="" />
          </label>
        ) : null}
        <label className="oml-lb">
          {t("paste")}
          <textarea className="oml-in kl-paste" rows={5} value={paste} onChange={(event) => setPaste(event.target.value)} placeholder={t("pastePlaceholder")} disabled={pending} data-keyword-list-paste="" />
          <span className="oml-hint">{t("pasteHint", { max: itemsMax })}</span>
        </label>
        {problem ? (
          <p className="oml-notice oml-inline" data-tone="bad" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="oml-row">
          <button type="submit" className="oml-btn" disabled={pending || !paste.trim() || (kind === "new" && !name.trim())} data-keyword-list-add="">
            {pending ? t("working") : t(`addAction.${kind}`)}
          </button>
          {onCancel ? (
            <button type="button" className="oml-btn3" onClick={onCancel} disabled={pending}>
              {t("cancel")}
            </button>
          ) : null}
        </div>
        {suggest ? <KeywordSuggestions config={suggest} picked={[...known, ...linesOf(paste)]} onPick={pick} disabled={pending} /> : null}
      </form>
    </section>
  );
}
