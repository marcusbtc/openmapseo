"use client";

import { validColor } from "./brand-model";

export function ColorInput({ label, value, unset, onChange }: { label: string; value: string; unset: string; onChange: (color: string) => void }) {
  const shown = validColor(value);
  return (
    <label className="br-color">
      <input type="color" value={(shown ?? unset).toLowerCase()} data-unset={shown ? undefined : ""} onChange={(event) => onChange(event.currentTarget.value.toUpperCase())} />
      {label}
    </label>
  );
}
