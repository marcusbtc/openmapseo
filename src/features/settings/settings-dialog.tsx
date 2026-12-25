"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";

function dialogById(id: string): HTMLDialogElement | null {
  const element = document.getElementById(id);
  return element instanceof HTMLDialogElement ? element : null;
}

export function OpenDialog({ dialog, className, label, children }: { dialog: string; className: string; label?: string; children: ReactNode }) {
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.closest("dialog")?.close();
    dialogById(dialog)?.showModal();
  };
  return (
    <button type="button" className={className} aria-haspopup="dialog" aria-label={label} onClick={open}>
      {children}
    </button>
  );
}

export function SettingsDialog({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const t = useTranslations("app.telas.settings");
  return (
    <dialog id={id} className="oml-dialog" aria-labelledby={`${id}-title`}>
      <div className="set-dialog">
        <div className="set-dialog-head">
          <h2 className="oml-h2" id={`${id}-title`}>
            {title}
          </h2>
          <button type="button" className="oml-btn3" onClick={() => dialogById(id)?.close()} aria-label={t("close")}>
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
