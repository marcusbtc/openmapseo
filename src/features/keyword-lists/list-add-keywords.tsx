"use client";

import { KeywordSuggestions } from "@/features/keyword-suggestions/chips";

import { updateKeywordListAction } from "./actions";
import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function ListAddKeywords({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, t, suggest, itemsMax } = setup;
  const { pending, paste, setPaste, keywords, run, addOne } = editor;

  return (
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
  );
}
