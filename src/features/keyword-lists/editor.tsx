"use client";

import { ListAddKeywords } from "./list-add-keywords";
import { ListDetails } from "./list-details";
import type { ListEditorSetup } from "./list-editor-setup";
import { ListGroups } from "./list-groups";
import { ListWords } from "./list-words";
import { useListEditor } from "./use-list-editor";

export function ListEditor(setup: ListEditorSetup) {
  const editor = useListEditor(setup);

  return (
    <div className="oml-col kl-editor" data-keyword-list={setup.list.id}>
      <ListDetails setup={setup} editor={editor} />

      {setup.canWrite ? <ListAddKeywords setup={setup} editor={editor} /> : null}

      <ListGroups setup={setup} editor={editor} />

      <ListWords setup={setup} editor={editor} />
    </div>
  );
}
