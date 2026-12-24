"use client";

import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { ListEditorState } from "./use-list-editor";

export function wordCount(t: ListEditorSetup["t"], n: number): string {
  return fill(n === 1 ? t.wordOne! : t.wordMany!, { n });
}

export function ListHeader({ setup, editor }: { setup: ListEditorSetup; editor: ListEditorState }) {
  const { list, profiles, t, canWrite } = setup;
  const owner = list.profileId ? profiles.find((p) => p.id === list.profileId)?.label : t.profileNone;
  const meta = [wordCount(t, list.items.length), owner].filter(Boolean).join(" · ");
  return (
    <div className="oml-row oml-sp">
      <div className="oml-col kl-heading">
        <h2 className="oml-h2 oml-h2-lg">{list.name}</h2>
        <p className="oml-s">{meta}</p>
      </div>
      <div className="oml-row">
        {canWrite && list.items.length > 0 ? (
          <button type="button" className="oml-btn2" aria-expanded={editor.panel === "add"} onClick={() => editor.togglePanel("add")} data-keyword-list-open-add="">
            {t.add}
          </button>
        ) : null}
        <button type="button" className="oml-btn3" aria-expanded={editor.panel === "options"} onClick={() => editor.togglePanel("options")} data-keyword-list-options="">
          {t.options}
        </button>
      </div>
    </div>
  );
}
