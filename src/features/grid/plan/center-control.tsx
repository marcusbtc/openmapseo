"use client";

import { useId, useState, useTransition, type KeyboardEvent } from "react";

import { findGridCenterAction } from "@/features/grid/actions";
import { CENTER_REACH_KM, centerDistanceKm, parseCoordinates, withinReach } from "@/features/grid/grid-center";
import type { Center } from "@/features/grid/lattice";
import type { PlanTexts } from "@/features/grid/plan/plan";

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

export function CenterControl({
  texts,
  business,
  center,
  onChange,
  disabled = false,
  lang = "en",
}: {
  texts: PlanTexts;
  business: Center;
  center: Center | null;
  onChange: (center: Center | null) => void;
  disabled?: boolean;
  lang?: string;
}) {
  const field = useId();
  const hint = useId();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [finding, find] = useTransition();
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const reach = number.format(CENTER_REACH_KM);
  const state = center ? fill(texts.centerMoved, { km: number.format(centerDistanceKm(business, center)) }) : texts.centerOnBusiness;

  function place(next: Center) {
    if (!withinReach(business, next)) {
      setError(fill(texts.centerTooFar, { km: reach }));
      return;
    }
    setError(null);
    onChange(next);
  }

  function look() {
    const text = query.trim();
    if (!text) return;
    const typed = parseCoordinates(text);
    if (typed) {
      place(typed);
      return;
    }
    find(async () => {
      const answer = await findGridCenterAction(text).catch(() => ({ status: "failed" as const }));
      if (answer.status === "found") place(answer.center);
      else setError(texts.centerNotFound);
    });
  }

  function enter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    look();
  }

  const busy = disabled || finding;
  return (
    <div className="gr-center" data-grid="center" data-moved={center ? "true" : "false"}>
      <p className="oml-p gr-plan-where">{texts.centerTitle}</p>
      <p className="oml-s" data-grid="center-state" aria-live="polite">
        {state}
      </p>
      <div className="gr-center-find">
        <label className="oml-lb gr-center-field" htmlFor={field}>
          {texts.centerSearch}
          <input id={field} className="oml-in" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={enter} aria-describedby={hint} autoComplete="off" maxLength={300} disabled={busy} data-grid="center-query" />
        </label>
        <div className="gr-plan-tools">
          <button type="button" className="oml-btn2 oml-sm" onClick={look} disabled={busy || !query.trim()} data-grid="center-find">
            {finding ? texts.centerFinding : texts.centerFind}
          </button>
          <button
            type="button"
            className="oml-btn3 oml-sm"
            onClick={() => {
              setError(null);
              onChange(null);
            }}
            disabled={busy || !center}
            data-grid="center-reset"
          >
            {texts.centerReset}
          </button>
        </div>
      </div>
      <p id={hint} className="oml-hint">
        {fill(texts.centerHint, { km: reach })}
      </p>
      {error ? (
        <p className="oml-notice oml-inline" data-tone="bad" role="status" data-grid="center-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
