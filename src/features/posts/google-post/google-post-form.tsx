"use client";

import { X } from "lucide-react";
import { TEXT_MAX, CTA_KINDS } from "@/platform/google-business/local-posts";

import { withFields, type Fields, type Phase } from "./google-post-fields";
import { ImageField } from "./google-post-image-field";
import type { EditorTexts, GooglePostEditor } from "./use-google-post-editor";

export function GooglePostForm({ phase, editor, texts }: { phase: Extract<Phase, { type: "editando" }>; editor: GooglePostEditor; texts: EditorTexts }) {
  const { setPhase, pending, uploadingPhoto, setUploadingPhoto, viewPreview, close } = editor;
  const c = phase.fields;
  const changes = (p: Partial<Fields>) => setPhase((current) => withFields(current, p));
  return (
    <form
      className="cx-post-board cx-post-editor"
      data-editor-post={phase.target === "novo" ? "new" : "edit"}
      onSubmit={(e) => {
        e.preventDefault();
        viewPreview(phase.target, c);
      }}
    >
      <div className="cx-post-dialog-head">
        <h3 id="postagem-editar-titulo" className="oml-h2">{phase.target === "novo" ? texts.new : texts.editTitle}</h3>
        <button type="button" className="oml-btn3 cx-post-close" aria-label={texts.cancel} disabled={pending} onClick={close}>
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <label className="oml-lb">
        <span>{texts.text}</span>
        <textarea className="oml-in" required rows={5} maxLength={TEXT_MAX} value={c.texto} onChange={(e) => changes({ texto: e.target.value })} />
        <span className="cx-post-count" aria-live="polite">
          {texts.count.replace("{n}", String([...c.texto].length))}
        </span>
      </label>
      <div className="cx-post-editor-row">
        <label className="oml-lb">
          <span>{texts.cta}</span>
          <select className="oml-in" value={c.cta} onChange={(e) => changes({ cta: e.target.value as Fields["cta"] })}>
            <option value="none">{texts.ctaNone}</option>
            {CTA_KINDS.map((t) => (
              <option key={t} value={t}>
                {texts.ctas[t]}
              </option>
            ))}
          </select>
        </label>
        {c.cta !== "none" && c.cta !== "CALL" ? (
          <label className="oml-lb">
            <span>{texts.ctaUrl}</span>
            <input className="oml-in" type="url" required inputMode="url" placeholder="https://" maxLength={2000} value={c.ctaUrl} onChange={(e) => changes({ ctaUrl: e.target.value })} />
          </label>
        ) : null}
      </div>
      <ImageField value={c.imagem} changes={(image) => changes({ imagem: image })} texts={texts} busy={setUploadingPhoto} />
      {phase.error ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {phase.error}
        </p>
      ) : null}
      <div className="cx-engine-buttons cx-post-editor-actions">
        <button type="submit" className="oml-btn" disabled={pending || uploadingPhoto} aria-busy={pending} data-post-preview="">
          {texts.preview}
        </button>
        <button type="button" className="oml-btn2" disabled={pending} onClick={close}>
          {texts.cancel}
        </button>
      </div>
    </form>
  );
}
