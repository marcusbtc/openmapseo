"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { validColor } from "./brand-model";

export function ColorInput({ label, value, unset, suggestions = [], hint, onChange }: { label: string; value: string; unset: string; suggestions?: readonly string[]; hint?: string | null; onChange: (color: string) => void }) {
  const t = useTranslations("app.brand");
  const id = useId();
  const shown = validColor(value);
  return (
    <div className="oml-lb" role="group" aria-label={label}>
      <label htmlFor={id}>{label}</label>
      <span className="br-color">
        <input type="color" aria-label={t("pickColor", { label })} value={(shown ?? unset).toLowerCase()} data-unset={shown ? undefined : ""} onChange={(event) => onChange(event.currentTarget.value.toUpperCase())} />
        <span className="br-color-code">
          <input id={id} className="oml-in" value={value} maxLength={7} placeholder="#RRGGBB" spellCheck={false} autoComplete="off" aria-describedby={hint ? `${id}-hint` : undefined} onChange={(event) => onChange(event.currentTarget.value)} />
        </span>
        {suggestions.map((color) => (
          <button key={color} type="button" className="br-swatch" style={{ background: color }} aria-label={t("useColor", { color })} title={color} aria-pressed={shown === color} onClick={() => onChange(color)} />
        ))}
      </span>
      {hint ? (
        <span id={`${id}-hint`} className="oml-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
