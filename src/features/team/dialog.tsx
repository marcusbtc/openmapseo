"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

export function TeamDialog({ title, lede, onClose, children }: { title: string; lede: ReactNode; onClose: () => void; children: ReactNode }) {
  const t = useTranslations("app.equipe");
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className="oml-dialog" aria-labelledby={id} onClose={(e) => (e.currentTarget.open ? undefined : onClose())}>
      <div className="team-dialog-head">
        <div className="oml-col team-dialog-title">
          <h2 className="oml-h2" id={id}>
            {title}
          </h2>
          <div className="oml-s">{lede}</div>
        </div>
        <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={t("close")}>
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
