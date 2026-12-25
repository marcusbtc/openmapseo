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

export function EditorGoogle({ title, profileId, postagens: posts, texts }: { title: ReactNode; profileId: string; postagens: GooglePost[]; texts: EditorTexts }) {
  const t = useTranslations("app.motores");
  const language = useLocale();
  const card: CardTexts = { noImage: t("pNoImage"), imageBroken: t("pImageBroken"), imageAlt: t.raw("pImageAlt") as string, open: t("pOpen") };
  const editor = useGooglePostEditor(texts, profileId);
  const { phase, setPhase, close } = editor;
  const data = (iso: string | null) => (iso ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso)) : null);
  const postNamed = (name: string) => posts.find((post) => post.name === name);
  const edit = (name: string) => {
    const post = postNamed(name);
    if (post) setPhase({ type: "editando", target: post.name, fields: fieldsOf(post) });
  };
  let window: ReactNode = null;
  let windowTitle = "";

  if (phase.type === "editando") {
    windowTitle = "postagem-editar-titulo";
    window = <GooglePostForm phase={phase} editor={editor} texts={texts} />;
  }

  if (phase.type === "previa") {
    windowTitle = "postagem-confirmar-titulo";
    window = <GooglePostPreview phase={phase} editor={editor} posts={posts} data={data} texts={texts} card={card} />;
  }

  return (
    <div className="pa-posts-body" data-editor-google="connected" data-business={profileId}>
      {window ? (
        <Window title={windowTitle} close={close}>
          {window}
        </Window>
      ) : null}
      <div className="pa-posts-head">
        {title}
        <button type="button" className="oml-btn2" onClick={() => setPhase({ type: "editando", target: "novo", fields: EMPTY })} data-post-new="">
          {texts.new}
        </button>
      </div>
      {phase.type === "lista" && phase.notice ? (
        <p className="oml-notice" data-tone={phase.notice.ok ? "ok" : "bad"} role="status">
          {phase.notice.text}
        </p>
      ) : null}
      {posts.length ? (
        <PostTiles
          posts={posts.map((post) => googleTile(post, texts.ctas, texts.states))}
          edit={{ label: texts.edit, lockedHint: texts.notEditable, canEdit: (id) => Boolean(postNamed(id)?.editavel), open: edit }}
        />
      ) : (
        <p className="oml-p">{texts.empty}</p>
      )}
    </div>
  );
}

function Window({ title, close: closePanel, children }: { title: string; close: () => void; children: ReactNode }) {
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
      aria-labelledby={title}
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
