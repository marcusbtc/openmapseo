"use client";

import { X } from "lucide-react";
import type { PostView } from "@/features/engines/analyses";
import type { GooglePost, Draft } from "@/platform/google-business/local-posts";

import type { Phase } from "./google-post-fields";
import { PostCard, type CardTexts } from "../post-card";
import type { EditorTexts, GooglePostEditor } from "./use-google-post-editor";

const hostOf = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};

export function GooglePostPreview({ phase, editor, posts, data, texts, card }: { phase: Extract<Phase, { type: "previa" }>; editor: GooglePostEditor; posts: GooglePost[]; data: (iso: string | null) => string | null; texts: EditorTexts; card: CardTexts }) {
  const { setPhase, pending, publish } = editor;
  const viewOf = (r: Draft, createdAt: string | null, link: string | null): PostView => ({
    data: createdAt ? createdAt.slice(0, 10) : null,
    texto: r.texto,
    cta: r.cta ? texts.ctas[r.cta] : "none",
    ctaUrl: r.ctaUrl,
    imagem: r.imagem,
    link,
  });
  const original = phase.target === "novo" ? null : posts.find((p) => p.name === phase.target);
  const r = phase.draft;
  const summary: Array<[string, string]> = [
    [texts.sumText, texts.chars.replace("{n}", String([...r.texto].length))],
    [texts.sumButton, r.cta ? [texts.ctas[r.cta], r.ctaUrl ? hostOf(r.ctaUrl) : null].filter(Boolean).join(" · ") : texts.sumNone],
    [texts.sumImage, r.imagem ? texts.sumWithImage : texts.sumNoImage],
  ];
  return (
    <section className="cx-post-board cx-post-preview" data-preview-post="" aria-describedby="postagem-confirmar-texto">
      <div className="cx-post-preview-stage">
        <p className="cx-post-preview-label">{texts.previewTitle}</p>
        <PostCard p={viewOf(r, original?.createdAt ?? null, original?.link ?? null)} data={data(original?.createdAt ?? null)} texts={card} />
      </div>
      <div className="cx-post-preview-side">
        <div className="cx-post-dialog-head">
          <h3 id="postagem-confirmar-titulo" className="oml-h2">{texts.confirmTitle}</h3>
          <button type="button" className="oml-btn3 cx-post-close" aria-label={texts.cancel} disabled={pending} onClick={close}>
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <p id="postagem-confirmar-texto" className="cx-post-hint">
          {texts.confirmText}
        </p>
        <dl className="cx-post-summary">
          {summary.map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
        {phase.error ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {phase.error}
          </p>
        ) : null}
        <div className="cx-engine-buttons">
          <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => publish(phase)} data-post-publish="">
            {pending ? texts.sending : texts.publish}
          </button>
          <button type="button" className="oml-btn2" disabled={pending} onClick={() => setPhase({ type: "editando", target: phase.target, fields: phase.fields })}>
            {texts.back}
          </button>
        </div>
      </div>
    </section>
  );
}
