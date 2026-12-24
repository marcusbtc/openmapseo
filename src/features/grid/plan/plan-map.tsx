"use client";

import { useId, useRef, type ReactNode } from "react";

import { BusinessPin } from "@/features/grid/plan/business-pin";
import { densePlan, inView, isCenterPin, pinKey, type PlanPreview, type PlanTexts } from "@/features/grid/plan/plan";
import { useCenterDrag, usePinFocus, type CenterDrag } from "@/features/grid/plan/plan-map-gestures";

export type { PlanTexts } from "@/features/grid/plan/plan";

export type PlanSource = "exact" | "address" | "city";

export type PlanTools = {
  onToggle: (row: number, column: number) => void;
  onAddRing: () => void;
  onReset: () => void;
  canAddRing: boolean;
  canReset: boolean;
  ringAdded: boolean;
};

const TAP = 44;

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

export function pinLabel(texts: PlanTexts, row: number, column: number, on: boolean): string {
  const parts = [
    row < 0 ? fill(texts.pinNorth, { n: -row }) : null,
    row > 0 ? fill(texts.pinSouth, { n: row }) : null,
    column > 0 ? fill(texts.pinEast, { n: column }) : null,
    column < 0 ? fill(texts.pinWest, { n: -column }) : null,
  ].filter((part): part is string => part !== null);
  return fill(texts.pinLabel, { where: parts.join(", "), state: on ? texts.pinOn : texts.pinOff });
}

function CenterPin({ center, place, label, disabled }: { center: CenterDrag; place: { left: string; top: string }; label: string; disabled: boolean }) {
  const { drag } = center;
  return (
    <button
      type="button"
      className="gr-plan-center"
      data-grid="center-pin"
      data-dragging={drag ? "true" : undefined}
      aria-label={label}
      disabled={disabled}
      style={{ ...place, ...(drag ? { transform: `translate(calc(-50% + ${drag.x}px), calc(-50% + ${drag.y}px))` } : {}) }}
      onPointerDown={center.start}
      onPointerMove={center.move}
      onPointerUp={center.end}
      onPointerCancel={center.cancel}
      onKeyDown={center.nudge}
    >
      <span className="gr-plan-dot" data-on="true" data-center="true" aria-hidden="true" />
    </button>
  );
}

export function PlanMap({
  plan,
  active,
  texts,
  name,
  address,
  city,
  source,
  lang = "en",
  spanKm,
  tools,
  disabled = false,
  moved = false,
  onCenterMove,
  children,
}: {
  plan: PlanPreview;
  active: ReadonlySet<string>;
  texts: PlanTexts;
  name: string;
  address: string | null;
  city: string | null;
  source: PlanSource;
  lang?: string;
  spanKm: number;
  tools?: PlanTools;
  disabled?: boolean;
  moved?: boolean;
  onCenterMove?: (north: number, east: number) => void;
  children?: ReactNode;
}) {
  const hint = useId();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const map = useRef<HTMLDivElement>(null);
  const pins = usePinFocus(plan, buttons);
  const center = useCenterDrag(plan, map, disabled, onCenterMove);
  const approximate = source === "address" ? texts.planFromAddress : source === "city" ? fill(texts.planFromCity, { city: city ?? "" }) : null;
  const where = address?.trim() || city?.trim() || null;
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const on = plan.pins.filter((pin) => active.has(pinKey(pin.row, pin.column))).length;

  const showBusiness = inView(plan.business);

  return (
    <div className="gr-map-frame gr-plan-frame">
      <div className="gr-plan-viewport">
        <div
          ref={map}
          className="gr-map gr-plan-map"
          role="group"
          aria-label={fill(texts.planAria, { name, n: on })}
          aria-describedby={hint}
          data-dense={densePlan(plan.size) ? "true" : "false"}
          data-size={plan.size}
          style={{
            aspectRatio: `${plan.width} / ${plan.height}`,
            ["--gr-pitch-x" as string]: `${plan.pitchX}%`,
            ["--gr-pitch-y" as string]: `${plan.pitchY}%`,
            ["--gr-tap-width" as string]: `${Math.ceil((TAP * 100) / plan.pitchX)}px`,
          }}
        >
          <p id={hint} className="gr-sr">
            {texts.pinsKeys}
          </p>
          <div className="gr-plan-tiles" aria-hidden="true">
            {plan.tiles.map((tile) => (
              <img key={tile.url} alt="" src={tile.url} width={256} height={256} style={{ left: `${tile.left}%`, top: `${tile.topo}%`, width: `${tile.width}%`, height: `${tile.height}%` }} />
            ))}
          </div>
          {plan.pins.map((pin) => {
            const key = pinKey(pin.row, pin.column);
            const isOn = active.has(key);
            const place = { left: `${pin.left}%`, top: `${pin.topo}%` };
            if (isCenterPin(pin.row, pin.column)) {
              if (!onCenterMove) return <span key={key} className="gr-plan-dot" data-on="true" data-center="true" aria-hidden="true" style={place} />;
              return <CenterPin key={key} center={center} place={place} label={texts.centerPinLabel} disabled={disabled} />;
            }
            return (
              <button
                key={key}
                ref={(node) => {
                  if (node) buttons.current.set(key, node);
                  else buttons.current.delete(key);
                }}
                type="button"
                className="gr-plan-hit"
                data-pin={key}
                data-on={isOn ? "true" : "false"}
                aria-pressed={isOn}
                aria-label={pinLabel(texts, pin.row, pin.column, isOn)}
                tabIndex={key === pins.roving ? 0 : -1}
                disabled={disabled || !tools}
                style={place}
                onFocus={() => pins.setFocused(key)}
                onKeyDown={(event) => pins.move(event, pin.row, pin.column)}
                onClick={() => tools?.onToggle(pin.row, pin.column)}
              >
                <span className="gr-plan-dot" data-on={isOn ? "true" : "false"} aria-hidden="true" />
              </button>
            );
          })}
          {showBusiness ? (
            <span className="gr-plan-pin" aria-hidden="true" style={{ left: `${plan.business.left}%`, top: `${plan.business.topo}%` }}>
              <BusinessPin />
            </span>
          ) : null}
        </div>
      </div>
      <div className="gr-plan-notes">
        <p className="oml-s gr-plan-status" data-grid="pins-on" aria-live="polite">
          {fill(texts.pinsOn, { on, total: plan.pins.length })}
        </p>
        {tools ? (
          <div className="gr-plan-tools">
            <button type="button" className="oml-btn2 oml-sm" data-grid="add-ring" onClick={tools.onAddRing} disabled={disabled || !tools.canAddRing}>
              {texts.addRing}
            </button>
            <button type="button" className="oml-btn3 oml-sm" data-grid="reset" onClick={tools.onReset} disabled={disabled || !tools.canReset}>
              {texts.reset}
            </button>
          </div>
        ) : null}
        {tools?.ringAdded ? <p className="oml-s">{texts.ringAdded}</p> : null}
        {where ? <p className="oml-p gr-plan-where">{where}</p> : null}
        {approximate ? (
          <p className="oml-s" data-grid="approximate">
            {approximate}
          </p>
        ) : null}
        <p className="oml-s" data-grid="coverage">
          {fill(moved ? texts.planCoverageCenter : texts.planCoverage, { total: on, step: number.format(plan.spacing / 1000), span: number.format(spanKm) })}
        </p>
        {children}
        <p className="oml-s">
          {texts.mapCredit} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
        </p>
      </div>
    </div>
  );
}
