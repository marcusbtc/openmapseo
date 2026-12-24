"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function Window({ close: closePanel, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="oml-dialog fg-window"
      aria-labelledby="ficha-google-janela"
      onCancel={(e) => {
        e.preventDefault();
        closePanel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePanel();
      }}
    >
      {children}
    </dialog>
  );
}
