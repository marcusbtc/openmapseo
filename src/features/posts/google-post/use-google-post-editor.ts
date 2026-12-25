"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { prepareGooglePost, publishGooglePost } from "@/features/posts/google-post/google-actions";
import type { CtaKind } from "@/platform/google-business/local-posts";

import type { Fields, Phase } from "./google-post-fields";

export type EditorTexts = Record<string, string> & {
  ctas: Record<CtaKind, string>;
  states: Record<string, string>;
  errors: Record<string, string>;
};

export type GooglePostEditor = ReturnType<typeof useGooglePostEditor>;

export function useGooglePostEditor(texts: EditorTexts, profileId: string) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ type: "lista" });
  const [pending, begin] = useTransition();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const errorOf = (code: string) => texts.errors[code] ?? texts.errors.indisponivel;

  const viewPreview = (target: string, fields: Fields) =>
    begin(async () => {
      const r = await prepareGooglePost(profileId, target, fields).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ type: "editando", target: target, fields: fields, error: errorOf(r.erro) });
      setPhase({ type: "previa", target: target, fields: fields, draft: r.rascunho, signature: r.assinatura });
    });

  const publish = (f: Extract<Phase, { type: "previa" }>) =>
    begin(async () => {
      const r = await publishGooglePost(profileId, f.target, f.draft, f.signature, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, error: errorOf(r.erro) });
      setPhase({ type: "lista", notice: { ok: true, text: texts.published } });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ type: "lista" });
  };
  return { phase, setPhase, pending, uploadingPhoto, setUploadingPhoto, viewPreview, publish, close };
}
