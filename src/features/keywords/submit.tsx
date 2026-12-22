"use client";

import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

export function SearchButton({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="oml-btn pk-submit" type="submit" disabled={pending} aria-busy={pending || undefined}>
      {pending ? <LoaderCircle size={16} strokeWidth={2} className="keywords-spin" aria-hidden="true" /> : null}
      {pending ? busy : label}
    </button>
  );
}
