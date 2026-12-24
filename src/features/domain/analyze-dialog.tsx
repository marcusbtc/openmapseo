"use client";

import { X } from "lucide-react";
import { useId, useRef, type ComponentProps } from "react";

import { AnalyzeDomain } from "./analyze-form";

export function AnalyzeDialog({ label, title, close, className, ...form }: ComponentProps<typeof AnalyzeDomain> & { label: string; title: string; close: string; className: string }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog ref={dialog} className="oml-dialog dom-dialog" aria-labelledby={heading}>
        <div className="dom-dialog-head">
          <h2 className="oml-h2" id={heading}>
            {title}
          </h2>
          <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={close}>
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <AnalyzeDomain {...form} />
      </dialog>
    </>
  );
}
