import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EMPTY, withFields, type Phase } from "./google-post-fields";

const PHOTO = "https://example.test/photo.jpg";

describe("Google post editor while a photo is uploading", () => {
  it("keeps the text typed after the upload started", () => {
    const opened: Phase = { tipo: "editando", alvo: "novo", campos: EMPTY };
    const typed = withFields(opened, { texto: "Open on Sunday" });
    const uploaded = withFields(typed, { imagem: PHOTO });
    assert.deepEqual(uploaded, { tipo: "editando", alvo: "novo", campos: { ...EMPTY, texto: "Open on Sunday", imagem: PHOTO }, erro: undefined });
  });

  it("stays closed when the upload ends after the person cancelled", () => {
    const closed: Phase = { tipo: "lista" };
    assert.equal(withFields(closed, { imagem: PHOTO }), closed);
  });

  it("clears the last error when a field changes", () => {
    const failed: Phase = { tipo: "editando", alvo: "novo", campos: EMPTY, erro: "Google did not answer" };
    assert.equal((withFields(failed, { texto: "New text" }) as { erro?: string }).erro, undefined);
  });
});
