"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const LOGO_MAX_BYTES = 5 * 1024 * 1024;

export type LogoState = { url: string | null; file: File | null; removed: boolean };

export function useLogo(saved: string | null) {
  const [logo, setLogo] = useState<LogoState>({ url: saved, file: null, removed: false });
  const { url } = logo;
  useEffect(() => () => {
    if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
  }, [url]);
  return {
    logo,
    pick: (file: File) => setLogo({ url: URL.createObjectURL(file), file, removed: false }),
    remove: () => setLogo({ url: null, file: null, removed: true }),
    stored: () => setLogo((current) => ({ ...current, file: null, removed: false })),
  };
}

export function logoFields(form: FormData, logo: LogoState): void {
  if (logo.file) form.set("logo", logo.file);
  if (logo.removed) form.set("removeLogo", "on");
}

export function LogoInput({ logo, name, onPick, onRemove }: { logo: LogoState; name: string; onPick: (file: File) => void; onRemove: () => void }) {
  const t = useTranslations("app.brand");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<"logoType" | "logoSize" | null>(null);

  const take = (file: File | undefined) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return setProblem("logoType");
    if (file.size > LOGO_MAX_BYTES) return setProblem("logoSize");
    setProblem(null);
    onPick(file);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    take(event.dataTransfer.files[0]);
  };

  return (
    <div className="oml-lb">
      <label className="cx-only-reader" htmlFor={id}>{t("logo")}</label>
      <div className="br-logo" data-over={over || undefined} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <input
          ref={input}
          id={id}
          className="cx-only-reader"
          type="file"
          accept={LOGO_TYPES.join(",")}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(event) => {
            take(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
        {logo.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview or stored upload
          <img className="br-logo-image" src={logo.url} alt={t("logoAlt", { name })} />
        ) : (
          <span className="br-logo-blank" aria-hidden="true">
            <ImageUp size={22} strokeWidth={1.6} />
          </span>
        )}
        <span className="br-logo-actions">
          <button type="button" className="oml-btn2 oml-sm" onClick={() => input.current?.click()}>
            {logo.url ? t("changeLogo") : t("pickLogo")}
          </button>
          {logo.url ? (
            <button type="button" className="oml-btn3 oml-sm" onClick={onRemove} aria-label={t("removeLogo")} title={t("removeLogo")}>
              <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      </div>
      {problem ? (
        <span id={`${id}-problem`} className="oml-hint oml-bad" role="alert">
          {t(problem)}
        </span>
      ) : null}
    </div>
  );
}
