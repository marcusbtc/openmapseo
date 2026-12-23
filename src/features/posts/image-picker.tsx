"use client";

import { useRef, useState } from "react";

import type { ProfilePhoto } from "@/platform/google-business/media";

import { AiImagePanel } from "./ai-image-panel";
import { listProfilePhotosAction, uploadGooglePostPhoto } from "./google-actions";
import { PHOTO_ORIGINAL_MAX, PHOTO_TYPES, shrinkPhoto } from "./photo-shrink";
import { PostImage } from "./post-image";

export type ImagePickerTexts = {
  label: string;
  none: string;
  upload: string;
  uploading: string;
  pick: string;
  loading: string;
  remove: string;
  pickerLabel: string;
  noPhotos: string;
  choose: (n: number) => string;
  alt: string;
  error: (code: string) => string;
};

export type AiImageSetup = { price: number; label: string; promptOf: () => string };

type State = { kind: "idle" } | { kind: "busy"; what: "upload" | "photos" } | { kind: "error"; code: string };

export function ImagePicker({
  value,
  profileId,
  disabled,
  texts,
  ai = null,
  onChange,
}: {
  value: string | null;
  profileId: string | null;
  disabled: boolean;
  texts: ImagePickerTexts;
  ai?: AiImageSetup | null;
  onChange: (url: string | null) => void;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [photos, setPhotos] = useState<ProfilePhoto[] | null>(null);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const busy = state.kind === "busy";

  async function upload(picked: File | undefined) {
    if (!picked) return;
    if (!PHOTO_TYPES.includes(picked.type)) return setState({ kind: "error", code: "foto_tipo" });
    if (picked.size > PHOTO_ORIGINAL_MAX) return setState({ kind: "error", code: "foto_tamanho" });
    setState({ kind: "busy", what: "upload" });
    try {
      const form = new FormData();
      form.set("foto", new File([await shrinkPhoto(picked)], "foto.jpg", { type: "image/jpeg" }));
      const result = await uploadGooglePostPhoto(form);
      if (!result.ok) return setState({ kind: "error", code: result.erro });
      onChange(result.url);
      setState({ kind: "idle" });
    } catch (error) {
      setState({ kind: "error", code: error instanceof Error && error.message.startsWith("foto_") ? error.message : "foto_falhou" });
    }
  }

  async function loadPhotos() {
    setState({ kind: "busy", what: "photos" });
    const result = await listProfilePhotosAction(profileId).catch(() => ({ ok: false as const, erro: "indisponivel" as const }));
    if (!result.ok) return setState({ kind: "error", code: result.erro });
    setPhotos(result.photos);
    setState({ kind: "idle" });
  }

  return (
    <fieldset className="oml-col ap-image" data-image={value ? "set" : "none"}>
      <legend className="oml-lb">{texts.label}</legend>
      <div className="ap-image-row">
        <div className="ap-image-thumb">
          <PostImage key={value ?? "none"} src={value} alt={texts.alt} aviso={texts.none} />
        </div>
        <div className="oml-row ap-image-actions">
          <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} onClick={() => file.current?.click()}>
            {state.kind === "busy" && state.what === "upload" ? texts.uploading : texts.upload}
          </button>
          <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} aria-expanded={photos !== null} onClick={loadPhotos}>
            {state.kind === "busy" && state.what === "photos" ? texts.loading : texts.pick}
          </button>
          {ai ? (
            <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} aria-expanded={aiPrompt !== null} onClick={() => setAiPrompt(aiPrompt === null ? ai.promptOf() : null)} data-ai-image-open="">
              {ai.label}
            </button>
          ) : null}
          {value ? (
            <button type="button" className="oml-btn3 oml-sm" disabled={disabled || busy} onClick={() => onChange(null)}>
              {texts.remove}
            </button>
          ) : null}
          <input ref={file} type="file" accept={PHOTO_TYPES.join(",")} hidden onChange={(event) => void upload(event.target.files?.[0])} />
        </div>
      </div>
      {ai && aiPrompt !== null ? <AiImagePanel profileId={profileId} price={ai.price} initialPrompt={aiPrompt} disabled={disabled} onUse={(url) => onChange(url)} onClose={() => setAiPrompt(null)} /> : null}
      {state.kind === "error" ? (
        <p className="oml-s oml-bad" role="alert">
          {texts.error(state.code)}
        </p>
      ) : null}
      {photos !== null ? (
        photos.length ? (
          <div className="ap-image-grid" role="group" aria-label={texts.pickerLabel}>
            {photos.map((photo, index) => (
              <button
                key={photo.name}
                type="button"
                className="ap-image-option"
                aria-pressed={value === photo.url}
                aria-label={texts.choose(index + 1)}
                disabled={disabled}
                onClick={() => {
                  onChange(photo.url);
                  setPhotos(null);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
              </button>
            ))}
          </div>
        ) : (
          <p className="oml-s">{texts.noPhotos}</p>
        )
      ) : null}
    </fieldset>
  );
}
