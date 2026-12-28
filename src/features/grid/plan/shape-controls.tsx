"use client";

import { useId, useRef } from "react";

import type { SpacingMeters } from "@/features/grid/lattice";
import type { GridLevel } from "@/features/grid/model";

export type LevelOption = { id: GridLevel; label: string; costByCount: readonly number[]; regularByCount?: readonly number[] };

export type SpacingOption = { meters: SpacingMeters; km: string; label: string };

export function SizeMenu({ label, sizes, size, sizeText, disabled, onPick }: { label: string; sizes: readonly number[]; size: number; sizeText: string; disabled: boolean; onPick: (size: number) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  return (
    <div className="oml-lb gr-field">
      <span aria-hidden="true">{label}</span>
      <details className="gr-menu" ref={menu}>
        <summary className="oml-in gr-choice" aria-label={`${label}: ${sizeText}`} aria-disabled={disabled || undefined}>
          <span>{sizeText}</span>
          <svg className="gr-arrow" width="10" height="6" viewBox="0 0 10 6" aria-hidden="true">
            <path d="M.5.5 5 5 9.5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </summary>
        <div className="oml-tile gr-menu-list" role="group" aria-label={label}>
          {sizes.map((n) => (
            <button
              key={n}
              type="button"
              className="gr-menu-item"
              aria-pressed={n === size}
              disabled={disabled}
              onClick={() => {
                onPick(n);
                menu.current?.removeAttribute("open");
              }}
            >
              {n}×{n}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}

export function SpacingChoice({ label, spacings, spacing, disabled, onPick }: { label: string; spacings: readonly SpacingOption[]; spacing: SpacingMeters; disabled: boolean; onPick: (meters: SpacingMeters) => void }) {
  const labelId = useId();
  return (
    <div className="oml-lb gr-field gr-field--spacing">
      <span id={labelId}>{label}</span>
      <div className="oml-seg gr-spacing" role="group" aria-labelledby={labelId}>
        {spacings.map((option) => (
          <button key={option.meters} type="button" aria-pressed={option.meters === spacing} disabled={disabled} onClick={() => onPick(option.meters)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LevelChoice({ title, levels, level, disabled, onPick, open = false }: { title: string; levels: readonly LevelOption[]; level: GridLevel; disabled: boolean; onPick: (level: GridLevel) => void; open?: boolean }) {
  return (
    <details className="oml-fold gr-levels" open={open || undefined}>
      <summary>{title}</summary>
      <fieldset className="gr-levels-list" disabled={disabled}>
        <legend className="gr-sr">{title}</legend>
        {levels.map((option) => (
          <label key={option.id} className="gr-level">
            <input type="radio" name="level" value={option.id} checked={option.id === level} onChange={() => onPick(option.id)} />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}
