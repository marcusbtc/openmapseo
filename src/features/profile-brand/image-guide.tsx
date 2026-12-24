"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition, type FormEvent } from "react";

import { PHOTO_TYPES, shrinkPhoto } from "@/features/posts/photo-shrink";

import type { ProfileBrandResult, ReferenceResult } from "./actions";
import { IMAGE_STYLE_MAX, REFERENCES_MAX } from "./model";

type Props = {
  saveStyle: (form: FormData) => Promise<ProfileBrandResult>;
  add: (form: FormData) => Promise<ReferenceResult>;
  remove: (url: string) => Promise<ReferenceResult>;
  initialStyle: string | null;
  initialReferences: string[];
};

export function ImageGuide({ saveStyle, add, remove, initialStyle, initialReferences }: Props) {
  const t = useTranslations("app.brand");
  const id = useId();
  const [style, setStyle] = useState(initialStyle ?? "");
  const [result, setResult] = useState<ProfileBrandResult | null>(null);
  const [saving, startSaving] = useTransition();
  const [references, setReferences] = useState(initialReferences);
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
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData();
    form.set("imageStyle", style);
    startSaving(async () => setResult(await saveStyle(form).catch((): ProfileBrandResult => ({ ok: false, message: failed }))));
  };

  return (
    <section className="oml-card" aria-labelledby={`${id}-title`} data-brand="image-guide">
      <div>
        <h2 id={`${id}-title`} className="oml-h2">{t("profile.imagesTitle")}</h2>
        <p className="oml-s">{t("profile.imagesText")}</p>
      </div>
      <div className="br-guide-parts">
        <div className="oml-lb" role="group" aria-labelledby={`${id}-references`}>
          <span id={`${id}-references`}>{t("profile.references", { count: references.length, max: REFERENCES_MAX })}</span>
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
                  {working ? t("profile.addingReference") : t("profile.addReference")}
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
        <form className="oml-form" onSubmit={submit}>
          <label className="oml-lb">
            {t("profile.style")}
            <textarea
              className="oml-in"
              rows={4}
              maxLength={IMAGE_STYLE_MAX}
              value={style}
              placeholder={t("profile.stylePlaceholder")}
              onChange={(event) => {
                setStyle(event.currentTarget.value);
                setResult(null);
              }}
            />
          </label>
          <div className="br-save">
            <button type="submit" className="oml-btn2" disabled={saving} aria-busy={saving}>
              {saving ? t("saving") : t("profile.saveStyle")}
            </button>
            {result ? (
              <p role={result.ok ? "status" : "alert"} className={result.ok ? "oml-s oml-ok" : "oml-s oml-bad"}>
                {result.message}
              </p>
            ) : null}
          </div>
        </form>
      </div>
    </section>
  );
}
