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

export function ImageField({ value, changes, texts, busy }: { value: string; changes: (v: string) => void; texts: EditorTexts; busy: (v: boolean) => void }) {
  const [preview, setPreview] = useState(value.trim());
  const [local, setLocal] = useState<string | null>(null);
  const [state, setState] = useState<{ type: "parado" } | { type: "enviando" } | { type: "erro"; code: string }>({ type: "parado" });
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
    const t = setTimeout(() => setPreview(value.trim()), 400);
    return () => clearTimeout(t);
  }, [value]);
  useEffect(() => {
    if (local && state.type !== "enviando" && preview === value.trim() && preview) {
      const t = setTimeout(() => {
        URL.revokeObjectURL(local);
        setLocal(null);
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [local, state, preview, value]);

  const send = async (f: File | undefined) => {
    if (!f) return;
    const error = (code: string) => {
      setLocal((before) => {
        if (before) URL.revokeObjectURL(before);
        return null;
      });
      setState({ type: "erro", code: code });
      busy(false);
    };
    if (!PHOTO_TYPES.includes(f.type)) return error("foto_tipo");
    if (f.size > PHOTO_ORIGINAL_MAX) return error("foto_tamanho");
    if (local) URL.revokeObjectURL(local);
    setLocal(URL.createObjectURL(f));
    setState({ type: "enviando" });
    busy(true);
    try {
      const form = new FormData();
      form.set("foto", new File([await shrinkPhoto(f)], "foto.jpg", { type: "image/jpeg" }));
      const r = await uploadGooglePostPhoto(form);
      if (!open.current) return;
      if (!r.ok) return error(r.erro);
      changes(r.url);
      setState({ type: "parado" });
      busy(false);
    } catch (e) {
      if (open.current) error(e instanceof Error && e.message.startsWith("foto_") ? e.message : "foto_falhou");
    }
  };

  const ok = validHttps(preview);
  const notice = !preview ? texts.sumNoImage : ok ? texts.imageFailed : texts.errors.imagem_url;
  const status = state.type === "enviando" ? "enviando" : state.type === "erro" ? "erro" : local ? "arquivo" : !preview ? "vazia" : ok ? "link" : "invalida";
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
          <PostImage key={ok ? preview : `x-${preview ? 1 : 0}`} src={ok ? preview : null} alt={texts.imageThumbAlt} aviso={notice} />
        )}
        {state.type === "enviando" ? (
          <span className="cx-post-editor-mini-state" role="status">
            {texts.uploading}
          </span>
        ) : null}
      </div>
      <div className="cx-post-editor-image-fields">
        <span className="oml-lb">{texts.imageSection}</span>
        <div className="cx-post-editor-image-actions">
          <button type="button" className="oml-btn2 oml-sm cx-post-choose" disabled={state.type === "enviando"} onClick={() => file.current?.click()} data-post-choose="">
            {value ? texts.replaceImage : texts.chooseImage}
          </button>
          <span className="cx-post-hint">{texts.dropHint}</span>
          {value && state.type !== "enviando" ? (
            <button
              type="button"
              className="cx-link cx-post-remove"
              onClick={() => {
                changes("");
                setState({ type: "parado" });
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
        {state.type === "erro" ? (
          <p className="oml-notice" data-tone="bad" role="alert">
            {texts.errors[state.code] ?? texts.errors.foto_falhou}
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
            value={value}
            onChange={(e) => {
              setState({ type: "parado" });
              changes(e.target.value);
            }}
          />
        </label>
        <span className="cx-post-hint">{texts.imageHint}</span>
      </div>
    </div>
  );
}
