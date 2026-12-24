"use client";

import { useEffect, useRef, useState } from "react";

import { uploadGooglePostPhoto } from "@/features/posts/google-post/google-actions";

import { PHOTO_ORIGINAL_MAX, PHOTO_TYPES, shrinkPhoto } from "../images/photo-shrink";
import { PostImage } from "../images/post-image";
import type { EditorTexts } from "./use-google-post-editor";

const validHttps = (u: string) => {
  try {
    return new URL(u.trim()).protocol === "https:";
  } catch {
    return false;
  }
};

export function ImageField({ valor, changes, texts, busy }: { valor: string; changes: (v: string) => void; texts: EditorTexts; busy: (v: boolean) => void }) {
  const [vista, setVista] = useState(valor.trim());
  const [local, setLocal] = useState<string | null>(null);
  const [state, setState] = useState<{ tipo: "parado" } | { tipo: "enviando" } | { tipo: "erro"; codigo: string }>({ tipo: "parado" });
  const [about, setAbout] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      busy(false);
    };
  }, [busy]);
  useEffect(() => {
    const t = setTimeout(() => setVista(valor.trim()), 400);
    return () => clearTimeout(t);
  }, [valor]);
  useEffect(() => {
    if (local && state.tipo !== "enviando" && vista === valor.trim() && vista) {
      const t = setTimeout(() => {
        URL.revokeObjectURL(local);
        setLocal(null);
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [local, state, vista, valor]);

  const send = async (f: File | undefined) => {
    if (!f) return;
    const error = (code: string) => {
      setLocal((before) => {
        if (before) URL.revokeObjectURL(before);
        return null;
      });
      setState({ tipo: "erro", codigo: code });
      busy(false);
    };
    if (!PHOTO_TYPES.includes(f.type)) return error("foto_tipo");
    if (f.size > PHOTO_ORIGINAL_MAX) return error("foto_tamanho");
    if (local) URL.revokeObjectURL(local);
    setLocal(URL.createObjectURL(f));
    setState({ tipo: "enviando" });
    busy(true);
    try {
      const form = new FormData();
      form.set("foto", new File([await shrinkPhoto(f)], "foto.jpg", { type: "image/jpeg" }));
      const r = await uploadGooglePostPhoto(form);
      if (!open.current) return;
      if (!r.ok) return error(r.erro);
      changes(r.url);
      setState({ tipo: "parado" });
      busy(false);
    } catch (e) {
      if (open.current) error(e instanceof Error && e.message.startsWith("foto_") ? e.message : "foto_falhou");
    }
  };

  const ok = validHttps(vista);
  const notice = !vista ? texts.sumNoImage : ok ? texts.imageFailed : texts.errors.imagem_url;
  const status = state.tipo === "enviando" ? "enviando" : state.tipo === "erro" ? "erro" : local ? "arquivo" : !vista ? "vazia" : ok ? "link" : "invalida";
  return (
    <div
      className={`cx-post-editor-image${about ? " cx-post-editor-image--about" : ""}`}
      data-editor-image={status}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setAbout(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbout(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setAbout(false);
        void send(e.dataTransfer.files[0]);
      }}
    >
      <div className="cx-post-editor-mini" aria-live="polite">
        {local ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cx-post-img" src={local} alt={texts.imageThumbAlt} />
        ) : (
          <PostImage key={ok ? vista : `x-${vista ? 1 : 0}`} src={ok ? vista : null} alt={texts.imageThumbAlt} aviso={notice} />
        )}
        {state.tipo === "enviando" ? (
          <span className="cx-post-editor-mini-state" role="status">
            {texts.uploading}
          </span>
        ) : null}
      </div>
      <div className="cx-post-editor-image-fields">
        <span className="oml-lb">{texts.imageSection}</span>
        <div className="cx-post-editor-image-actions">
          <button type="button" className="oml-btn2 oml-sm cx-post-choose" disabled={state.tipo === "enviando"} onClick={() => file.current?.click()} data-post-choose="">
            {valor ? texts.replaceImage : texts.chooseImage}
          </button>
          <span className="cx-post-hint">{texts.dropHint}</span>
          {valor && state.tipo !== "enviando" ? (
            <button
              type="button"
              className="cx-link cx-post-remove"
              onClick={() => {
                changes("");
                setState({ tipo: "parado" });
              }}
            >
              {texts.removeImage}
            </button>
          ) : null}
          <input
            ref={file}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            hidden
            data-post-file=""
            onChange={(e) => {
              void send(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        {state.tipo === "erro" ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {texts.errors[state.codigo] ?? texts.errors.foto_falhou}
          </p>
        ) : null}
        <label className="oml-lb">
          <span className="cx-post-hint">{texts.image}</span>
          <input
            className="oml-in"
            type="url"
            inputMode="url"
            placeholder="https://"
            maxLength={2000}
            value={valor}
            onChange={(e) => {
              setState({ tipo: "parado" });
              changes(e.target.value);
            }}
          />
        </label>
        <span className="cx-post-hint">{texts.imageHint}</span>
      </div>
    </div>
  );
}
