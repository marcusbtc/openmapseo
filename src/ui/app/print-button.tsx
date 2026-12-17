"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="oml-btn cx-print" onClick={() => window.print()}>
      <Printer size={17} strokeWidth={2.2} aria-hidden="true" /> {label}
    </button>
  );
}
