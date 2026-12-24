"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";

import { PostTiles } from "@/features/post-analysis/post-tiles";
import { googleTile } from "@/features/post-analysis/texts";
import type { GooglePost } from "@/platform/google-business/local-posts";

import { EMPTY, fieldsOf } from "./google-post-fields";
import { GooglePostForm } from "./google-post-form";
import { GooglePostPreview } from "./google-post-preview";
import type { CardTexts } from "../post-card";
import { useGooglePostEditor, type EditorTexts } from "./use-google-post-editor";

export function EditorGoogle({ title, profileId, postagens, texts }: { title: ReactNode; profileId: string; postagens: GooglePost[]; texts: EditorTexts }) {
  const t = useTranslations("app.motores");
  const idioma = useLocale();
  const cartao: CardTexts = { noImage: t("pNoImage"), imageBroken: t("pImageBroken"), imageAlt: t.raw("pImageAlt") as string, open: t("pOpen") };
  const editor = useGooglePostEditor(texts, profileId);
  const { phase, setPhase, close } = editor;
  const data = (iso: string | null) => (iso ? new Intl.DateTimeFormat(idioma, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso)) : null);
  const postNamed = (name: string) => postagens.find((post) => post.name === name);
  const edit = (name: string) => {
    const post = postNamed(name);
    if (post) setPhase({ tipo: "editando", alvo: post.name, campos: fieldsOf(post) });
  };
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
    <div className="pa-posts-body" data-editor-google="connected" data-business={profileId}>
      {window ? (
        <Window titulo={windowTitle} close={close}>
          {window}
        </Window>
      ) : null}
      <div className="pa-posts-head">
        {title}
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
        <PostTiles
          posts={postagens.map((post) => googleTile(post, texts.ctas, texts.states))}
          edit={{ label: texts.edit, lockedHint: texts.notEditable, canEdit: (id) => Boolean(postNamed(id)?.editavel), open: edit }}
        />
      ) : (
        <p className="oml-p">{texts.empty}</p>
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
