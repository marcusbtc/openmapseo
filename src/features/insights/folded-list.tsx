"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function FoldedList({ items, shown, more, less }: { items: ReactNode[]; shown: number; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <ol className="ins-terms" id={id}>
        {open ? items : items.slice(0, shown)}
      </ol>
      {items.length > shown ? (
        <button type="button" className="oml-btn2 oml-sm ins-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? less : more}
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
    </>
  );
}
