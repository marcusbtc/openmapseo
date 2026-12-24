"use client";

import { ListAddKeywords } from "./list-add-keywords";
import type { ListEditorSetup } from "./list-editor-setup";
import { ListHeader } from "./list-header";
import { ListOptions } from "./list-options";
import { ListWords } from "./list-words";
import { NextStepCard } from "./next-step-card";
import { useListEditor } from "./use-list-editor";

export function ListEditor(setup: ListEditorSetup) {
  const editor = useListEditor(setup);
  const empty = setup.list.items.length === 0;
  const adding = setup.canWrite && (empty || editor.panel === "add");

  return (
    <div className="oml-col kl-editor" data-keyword-list={setup.list.id}>
      <ListHeader setup={setup} editor={editor} />
      {editor.panel === "options" ? <ListOptions setup={setup} editor={editor} /> : null}
      {adding ? <ListAddKeywords setup={setup} editor={editor} /> : null}
      {editor.status ? (
        <p className="oml-notice" data-tone={editor.status.tone} role="status">
          {editor.status.text}
        </p>
      ) : null}
      {empty ? null : (
        <>
          {setup.numbers}
          {setup.step ? <NextStepCard step={setup.step} setup={setup} editor={editor} /> : null}
          <ListWords setup={setup} editor={editor} />
        </>
      )}
      {empty && !setup.canWrite ? (
        <p className="oml-empty oml-p">{setup.t.wordsEmpty}</p>
      ) : null}
    </div>
  );
}
