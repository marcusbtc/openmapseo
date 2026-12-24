"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import { PHOTO_TYPES, shrinkPhoto } from "@/features/posts/images/photo-shrink";

import type { ReferenceResult } from "./actions";
import { REFERENCES_MAX } from "./model";

export type PhotoActions = { add: (form: FormData) => Promise<ReferenceResult>; remove: (url: string) => Promise<ReferenceResult> };

export function ReferencePhotos({ add, remove, initial }: PhotoActions & { initial: string[] }) {
  const t = useTranslations("app.brand");
  const id = useId();
  const [references, setReferences] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, startWorking] = useTransition();

  const failed = t("failed");
  const settle = (answer: ReferenceResult) => {
    if (answer.ok) setReferences(answer.references);
    else setProblem(answer.message);
    return answer.ok;
  };
  const addAll = (files: File[]) =>
    startWorking(async () => {
      setProblem(null);
      for (const file of files) {
        try {
          const form = new FormData();
          form.set("photo", await shrinkPhoto(file), "photo.jpg");
          if (!settle(await add(form))) return;
        } catch (error) {
          setProblem(error instanceof Error && error.message === "foto_pequena" ? t("profile.referenceSmall") : t("profile.referenceFailed"));
          return;
        }
      }
    });
  const removeOne = (url: string) =>
    startWorking(async () => {
      setProblem(null);
      settle(await remove(url).catch((): ReferenceResult => ({ ok: false, message: failed })));
    });

  return (
    <div className="oml-lb" role="group" aria-labelledby={id}>
      <span id={id}>{t("profile.references")}</span>
      <ul className="br-photos" aria-busy={working}>
        {references.map((url, i) => (
          <li key={url}>
            {/* eslint-disable-next-line @next/next/no-img-element -- stored upload */}
            <img src={url} alt={t("profile.referenceAlt", { n: i + 1 })} />
            <button type="button" disabled={working} onClick={() => removeOne(url)} aria-label={t("profile.removeReference", { n: i + 1 })}>
              <X size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </li>
        ))}
        {references.length < REFERENCES_MAX ? (
          <li>
            <label className="br-photo-add" data-busy={working || undefined}>
              <input
                className="cx-only-reader"
                type="file"
                multiple
                disabled={working}
                accept={PHOTO_TYPES.join(",")}
                onChange={(event) => {
                  const files = [...(event.currentTarget.files ?? [])];
                  event.currentTarget.value = "";
                  if (files.length) addAll(files.slice(0, REFERENCES_MAX - references.length));
                }}
              />
              <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
              <span className="cx-only-reader">{working ? t("profile.addingReference") : t("profile.addReference")}</span>
            </label>
          </li>
        ) : null}
      </ul>
      {problem ? (
        <span className="oml-hint oml-bad" role="alert">
          {problem}
        </span>
      ) : null}
    </div>
  );
}
