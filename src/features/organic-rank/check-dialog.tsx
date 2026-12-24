"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, type ComponentProps } from "react";

import { TrackRank } from "@/features/organic-rank/track-button";

export function CheckDialog({ startOpen, ...form }: ComponentProps<typeof TrackRank> & { startOpen: boolean }) {
  const t = useTranslations("app.rankings");
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (startOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [startOpen]);

  return (
    <>
      <button type="button" className="oml-btn" onClick={() => dialog.current?.showModal()}>
        {t("checkAgain")}
      </button>
      <dialog ref={dialog} className="oml-dialog rk-dialog" aria-labelledby={title}>
        <div className="rk-dialog-head">
          <h2 className="oml-h2" id={title}>
            {t("formTitle")}
          </h2>
          <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={t("close")}>
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <TrackRank {...form} />
      </dialog>
    </>
  );
}
