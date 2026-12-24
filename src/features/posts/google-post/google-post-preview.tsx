"use client";

import { X } from "lucide-react";
import type { PostView } from "@/features/engines/analyses";
import type { GooglePost, Draft } from "@/platform/google-business/local-posts";

import type { Phase } from "./google-post-fields";
import { PostCard, type CardTexts } from "../post-card";
import type { EditorTexts, GooglePostEditor } from "./use-google-post-editor";

const hostDe = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};

export function GooglePostPreview({ phase, editor, postagens, data, texts, cartao }: { phase: Extract<Phase, { tipo: "previa" }>; editor: GooglePostEditor; postagens: GooglePost[]; data: (iso: string | null) => string | null; texts: EditorTexts; cartao: CardTexts }) {
  const { setPhase, pending, publish } = editor;
  const vista = (r: Draft, createdAt: string | null, link: string | null): PostView => ({
    data: createdAt ? createdAt.slice(0, 10) : null,
    texto: r.texto,
    cta: r.cta ? texts.ctas[r.cta] : "none",
    ctaUrl: r.ctaUrl,
    imagem: r.imagem,
    link,
  });
  const original = phase.alvo === "novo" ? null : postagens.find((p) => p.name === phase.alvo);
  const r = phase.rascunho;
  const summary: Array<[string, string]> = [
    [texts.sumText, texts.chars.replace("{n}", String([...r.texto].length))],
    [texts.sumButton, r.cta ? [texts.ctas[r.cta], r.ctaUrl ? hostDe(r.ctaUrl) : null].filter(Boolean).join(" · ") : texts.sumNone],
    [texts.sumImage, r.imagem ? texts.sumWithImage : texts.sumNoImage],
  ];
  return (
    <section className="cx-post-board cx-post-preview" data-preview-post="" aria-describedby="postagem-confirmar-texto">
      <div className="cx-post-preview-stage">
        <p className="cx-post-preview-label">{texts.previewTitle}</p>
        <PostCard p={vista(r, original?.criadaEm ?? null, original?.link ?? null)} data={data(original?.criadaEm ?? null)} texts={cartao} />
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
        {phase.erro ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {phase.erro}
          </p>
        ) : null}
        <div className="cx-engine-buttons">
          <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={() => publish(phase)} data-post-publish="">
            {pending ? texts.sending : texts.publish}
          </button>
          <button type="button" className="oml-btn2" disabled={pending} onClick={() => setPhase({ tipo: "editando", alvo: phase.alvo, campos: phase.campos })}>
            {texts.back}
          </button>
        </div>
      </div>
    </section>
  );
}
