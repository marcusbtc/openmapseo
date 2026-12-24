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
  const [phase, setPhase] = useState<Phase>({ tipo: "lista" });
  const [pending, begin] = useTransition();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const errorOf = (code: string) => texts.errors[code] ?? texts.errors.indisponivel;

  const viewPreview = (target: string, fields: Fields) =>
    begin(async () => {
      const r = await prepareGooglePost(profileId, target, fields).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ tipo: "editando", alvo: target, campos: fields, erro: errorOf(r.erro) });
      setPhase({ tipo: "previa", alvo: target, campos: fields, rascunho: r.rascunho, assinatura: r.assinatura });
    });

  const publish = (f: Extract<Phase, { tipo: "previa" }>) =>
    begin(async () => {
      const r = await publishGooglePost(profileId, f.alvo, f.rascunho, f.assinatura, true).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
      if (!r.ok) return setPhase({ ...f, erro: errorOf(r.erro) });
      setPhase({ tipo: "lista", aviso: { ok: true, texto: texts.published } });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ tipo: "lista" });
  };
  return { phase, setPhase, pending, uploadingPhoto, setUploadingPhoto, viewPreview, publish, close };
}
