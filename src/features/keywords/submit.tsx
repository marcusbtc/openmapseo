"use client";

import { useFormStatus } from "react-dom";

export function SearchButton({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="oml-btn pk-submit" type="submit" disabled={pending} aria-busy={pending}>
      {pending ? busy : label}
    </button>
  );
}
