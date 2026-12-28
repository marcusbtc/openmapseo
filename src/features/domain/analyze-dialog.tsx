"use client";

import { X } from "lucide-react";
import { useId, useRef, type ComponentProps } from "react";

import { AnalyzeDomain } from "./analyze-form";
import { useCanWrite } from "@/ui/app/writer";

export function AnalyzeDialog({ label, title, close, className, ...form }: ComponentProps<typeof AnalyzeDomain> & { label: string; title: string; close: string; className: string }) {
  const canWrite = useCanWrite();
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!canWrite) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog ref={dialog} className="oml-dialog" aria-labelledby={heading}>
        <div className="oml-dialog-head">
          <h2 className="oml-h2" id={heading}>
            {title}
          </h2>
          <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={close}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <AnalyzeDomain {...form} />
      </dialog>
    </>
  );
}
