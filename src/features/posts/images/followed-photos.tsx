"use client";

import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import Link from "@/ui/app/link";
import { OpenOnly } from "@/ui/app/opens";
import { useWork } from "@/ui/state/use-work";

import { PHOTO_TYPES } from "./photo-shrink";
import { uploadPhoto } from "./upload-photo";

export function FollowedPhotos({ photos, chosen, max, single, disabled, errorText, onToggle, onAdd }: { photos: string[]; chosen: string[]; max: number; single: boolean; disabled: boolean; errorText: (code: string) => string; onToggle: (url: string) => void; onAdd: (url: string) => void }) {
  const t = useTranslations("app.calendario.aiImage");
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, start] = useWork();
  const full = !single && chosen.length >= max;

  const add = (file: File) =>
    start(async () => {
      setProblem(null);
      const result = await uploadPhoto(file);
      if (result.ok) onAdd(result.url);
      else setProblem(errorText(result.code));
    });

  return (
    <div className="oml-lb" role="group" aria-label={t(single ? "photoToImprove" : "photos")}>
      <span>{t(single ? "photoToImprove" : "photos")}</span>
      <ul className="pi-photos" aria-busy={adding}>
        {photos.map((url, index) => {
          const on = chosen.includes(url);
          return (
            <li key={url}>
              <button type="button" className="pi-photo" aria-pressed={on} aria-label={t("photoN", { n: index + 1 })} disabled={disabled || (full && !on)} onClick={() => onToggle(url)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- stored upload or Google photo */}
                <img src={url} alt="" referrerPolicy="no-referrer" />
                {on ? (
                  <span className="pi-photo-mark">
                    <Check size={16} aria-hidden="true" />
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        <li>
          <label className="pi-photo-add" data-busy={adding || undefined}>
            <input
              className="cx-only-reader"
              type="file"
              accept={PHOTO_TYPES.join(",")}
              disabled={disabled || adding || full}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) add(file);
              }}
            />
            <Plus size={20} aria-hidden="true" />
            {t(adding ? "addingPhoto" : "addPhoto")}
          </label>
        </li>
      </ul>
      <span className="oml-hint">
        {t(single ? "photoToImproveHint" : "photosHint")}{" "}
        <OpenOnly to="/app/brand/profile">
          <Link href="/app/brand/profile">{t("brandLink")}</Link>
        </OpenOnly>
      </span>
      {problem ? (
        <span className="oml-hint oml-bad" role="alert">
          {problem}
        </span>
      ) : null}
    </div>
  );
}
