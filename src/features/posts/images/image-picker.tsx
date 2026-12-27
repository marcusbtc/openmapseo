"use client";

import { useRef, useState } from "react";

import type { ProfilePhoto } from "@/platform/google-business/media";

import { AiImagePanel, type AiImageSetup } from "./ai-image-panel";
import { listProfilePhotosAction } from "../google-post/google-actions";
import { PHOTO_TYPES } from "./photo-shrink";
import { PostImage } from "./post-image";
import { uploadPhoto } from "./upload-photo";

export type ImagePickerTexts = {
  label: string;
  none: string;
  upload: string;
  uploading: string;
  pick: string;
  loading: string;
  remove: string;
  ai: string;
  pickerLabel: string;
  noPhotos: string;
  choose: (n: number) => string;
  alt: string;
  error: (code: string) => string;
};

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
  const [studio, setStudio] = useState(ai?.startOpen ?? false);
  const file = useRef<HTMLInputElement>(null);
  const busy = state.kind === "busy";

  async function upload(picked: File | undefined) {
    if (!picked) return;
    setState({ kind: "busy", what: "upload" });
    const result = await uploadPhoto(picked);
    if (!result.ok) return setState({ kind: "error", code: result.code });
    onChange(result.url);
    setState({ kind: "idle" });
  }

  async function loadPhotos() {
    setState({ kind: "busy", what: "photos" });
    const result = await listProfilePhotosAction(profileId).catch(() => ({ ok: false as const, error: "indisponivel" as const }));
    if (!result.ok) return setState({ kind: "error", code: result.error });
    setPhotos(result.photos);
    setState({ kind: "idle" });
  }

  return (
    <fieldset className="oml-col ap-image" data-image={value ? "set" : "none"}>
      <legend className="oml-lb">{texts.label}</legend>
      <div className="ap-image-row">
        <div className="ap-image-thumb">
          <PostImage key={value ?? "none"} src={value} alt={texts.alt} notice={texts.none} />
        </div>
        <div className="oml-row ap-image-actions">
          <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} onClick={() => file.current?.click()}>
            {state.kind === "busy" && state.what === "upload" ? texts.uploading : texts.upload}
          </button>
          <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} aria-expanded={photos !== null} onClick={loadPhotos}>
            {state.kind === "busy" && state.what === "photos" ? texts.loading : texts.pick}
          </button>
          {ai ? (
            <button type="button" className="oml-btn2 oml-sm" disabled={disabled || busy} aria-expanded={studio} onClick={() => setStudio(!studio)} data-ai-image-open="">
              {texts.ai}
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
      {ai && studio ? <AiImagePanel profileId={profileId} setup={ai} current={value} disabled={disabled} errorText={texts.error} onUse={onChange} onClose={() => setStudio(false)} /> : null}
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
