"use client";

import { KeywordSuggestions } from "@/features/keyword-suggestions/chips";

import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListAddKeywords({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, t, suggest, itemsMax } = setup;
  const { pending, paste, setPaste, keywords, addPasted, toggleOne } = editor;
  const empty = list.items.length === 0;

  return (
    <section className="oml-card" aria-labelledby="kl-add">
      <h3 id="kl-add" className="oml-h2">
        {empty ? t.addFirstTitle : t.addTitle}
      </h3>
      <form
        className="oml-col"
        onSubmit={(event) => {
          event.preventDefault();
          addPasted();
        }}
      >
        <label className="oml-lb">
          {t.paste}
          <textarea className="oml-in kl-paste" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t.pastePlaceholder} disabled={pending} data-keyword-list-paste="" />
          <span className="oml-hint">{fill(t.pasteHint!, { max: itemsMax })}</span>
        </label>
        <div className="oml-row">
          <button type="submit" className={empty ? "oml-btn" : "oml-btn2"} disabled={pending || !paste.trim()} data-keyword-list-add="">
            {pending ? t.working : t.add}
          </button>
        </div>
      </form>
      {suggest ? <KeywordSuggestions config={suggest} picked={keywords} onPick={toggleOne} disabled={pending} /> : null}
    </section>
  );
}
