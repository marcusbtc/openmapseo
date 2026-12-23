"use client";

import { useEffect, useRef, type ReactNode } from "react";

import type { GooglePost } from "@/platform/google-business/local-posts";

import { EMPTY, fieldsOf } from "./google-post-fields";
import { GooglePostForm } from "./google-post-form";
import { GooglePostPreview } from "./google-post-preview";
import type { CardTexts } from "./post-card";
import { PostImage } from "./post-image";
import { useGooglePostEditor, type EditorTexts } from "./use-google-post-editor";

export function EditorGoogle({ profileId, local, postagens, texts, cartao, idioma }: { profileId: string; local: string; postagens: GooglePost[]; texts: EditorTexts; cartao: CardTexts; idioma: string }) {
  const editor = useGooglePostEditor(texts, profileId);
  const { phase, setPhase, close } = editor;
  const data = (iso: string | null) => (iso ? new Intl.DateTimeFormat(idioma, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso)) : null);
  let window: ReactNode = null;
  let windowTitle = "";

  if (phase.tipo === "editando") {
    windowTitle = "postagem-editar-titulo";
    window = <GooglePostForm phase={phase} editor={editor} texts={texts} />;
  }

  if (phase.tipo === "previa") {
    windowTitle = "postagem-confirmar-titulo";
    window = <GooglePostPreview phase={phase} editor={editor} postagens={postagens} data={data} texts={texts} cartao={cartao} />;
  }

  return (
    <div className="cx-post-manage" data-editor-google="connected" data-business={profileId}>
      {window ? (
        <Window titulo={windowTitle} close={close}>
          {window}
        </Window>
      ) : null}
      <div className="cx-post-manage-header">
        <p className="cx-post-hint">{texts.profile.replace("{local}", local)}</p>
        <button type="button" className="oml-btn2" onClick={() => setPhase({ tipo: "editando", alvo: "novo", campos: EMPTY })} data-post-new="">
          {texts.new}
        </button>
      </div>
      {phase.tipo === "lista" && phase.aviso ? (
        <p className="oml-notice" data-tone={phase.aviso.ok ? "ok" : "bad"} role="status">
          {phase.aviso.texto}
        </p>
      ) : null}
      {postagens.length ? (
        <ul className="oml-tile oml-flush cx-post-rows">
          {postagens.map((p) => (
            <PostRow
              key={p.name}
              p={p}
              data={data(p.criadaEm)}
              texts={texts}
              cartao={cartao}
              editar={() => setPhase({ tipo: "editando", alvo: p.name, campos: fieldsOf(p) })}
            />
          ))}
        </ul>
      ) : (
        <p className="cx-post-hint">{texts.empty}</p>
      )}
    </div>
  );
}

function Window({ titulo, close: closePanel, children }: { titulo: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="oml-dialog cx-post-window"
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        closePanel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePanel();
      }}
    >
      {children}
    </dialog>
  );
}

function PostRow({ p, data, texts, cartao, editar }: { p: GooglePost; data: string | null; texts: EditorTexts; cartao: CardTexts; editar: () => void }) {
  const cta = p.cta ? texts.ctas[p.cta] : null;
  return (
    <li className="cx-post-row" data-post-item="">
      <div className="cx-post-row-mini">
        <PostImage src={p.imagem} alt={cartao.imageAlt.replace("{date}", data ?? "")} aviso={p.imagem ? cartao.imageBroken : cartao.noImage} />
      </div>
      <div className="cx-post-row-body">
        <p className="cx-post-row-meta">
          {p.criadaEm && data ? <time dateTime={p.criadaEm.slice(0, 10)}>{data}</time> : null}
          {p.estado && p.estado !== "LIVE" ? <span className="cx-post-state">{texts.states[p.estado] ?? p.estado}</span> : null}
        </p>
        <p className="cx-post-row-text">{p.texto}</p>
        {cta ? (
          p.ctaUrl ? (
            <a className="cx-post-cta" href={p.ctaUrl} target="_blank" rel="noopener noreferrer nofollow">
              {cta}
            </a>
          ) : (
            <span className="cx-post-cta">{cta}</span>
          )
        ) : null}
      </div>
      <div className="cx-post-row-actions">
        {p.link ? (
          <a className="cx-link cx-post-link" href={p.link} target="_blank" rel="noopener noreferrer nofollow">
            {cartao.open}
          </a>
        ) : null}
        {p.editavel ? (
          <button type="button" className="oml-btn2 oml-sm cx-post-edit" onClick={editar} data-post-edit="">
            {texts.edit}
          </button>
        ) : (
          <span className="cx-post-hint">{texts.notEditable}</span>
        )}
      </div>
    </li>
  );
}
