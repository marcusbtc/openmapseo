"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";

export function DialogFrame({ dialog, title, children }: { dialog: RefObject<HTMLDialogElement | null>; title: string; children: ReactNode }) {
  const t = useTranslations("app.aiOverview");
  const id = useId();
  return (
    <dialog ref={dialog} className="oml-dialog ai-dialog" aria-labelledby={id}>
      <div className="ai-dialog-head">
        <h2 className="oml-h2" id={id}>
          {title}
        </h2>
        <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={t("close")}>
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function DialogButton({ label, title, main = false, startOpen = false, children }: { label: string; title: string; main?: boolean; startOpen?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (startOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [startOpen]);

  return (
    <>
      <button type="button" className={main ? "oml-btn" : "oml-btn2 oml-sm"} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <DialogFrame dialog={dialog} title={title}>
        {children}
      </DialogFrame>
    </>
  );
}
