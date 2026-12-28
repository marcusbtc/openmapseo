"use client";

import { useMemo, useReducer, useRef, useState } from "react";

import type { Center, PinOffset, SpacingMeters } from "@/features/grid/lattice";
import { CenterControl } from "@/features/grid/plan/center-control";
import { shiftCenter, withinReach } from "@/features/grid/grid-center";
import { activeOffsets, addRing, canAddRing, followScan, fullPlan, isFullSquare, NO_SCAN, planFrom, planPreview, planRequest, planSpanKm, resetPlan, togglePin, type PlanState, type ScanEvent } from "@/features/grid/plan/plan";
import { PlanMap, type PlanSource, type PlanTexts } from "@/features/grid/plan/plan-map";
import { showWhenHidden } from "@/features/grid/plan/show-when-hidden";
import { RunGrid, type RunGridProps } from "@/features/grid/run-grid";

export function GridPlan({
  center,
  texts,
  lede,
  name,
  address,
  city,
  source,
  lang,
  pins = null,
  gridCenter = null,
  run,
}: {
  center: Center;
  gridCenter?: Center | null;
  texts: PlanTexts;
  lede?: string;
  name: string;
  address: string | null;
  city: string | null;
  source: PlanSource;
  lang: string;
  pins?: readonly PinOffset[] | null;
  run: Omit<RunGridProps, "plan">;
}) {
  const [state, setState] = useState<PlanState>(() => planFrom(run.size, run.spacing, pins));
  const root = useRef<HTMLElement>(null);
  const [scan, follow] = useReducer(followScan, NO_SCAN);
  const onScan = (event: ScanEvent) => {
    follow(event);
    if (event.kind === "started") showWhenHidden(root.current?.querySelector(".gr-plan-map"));
  };
  const [moved, setMoved] = useState<Center | null>(gridCenter);
  const preview = useMemo(() => planPreview(moved ?? center, state.side, state.spacing, center), [moved, center, state.side, state.spacing]);
  const request = { ...planRequest(state), ...(moved ? { center: moved } : {}) };
  const moveBy = (north: number, east: number) => {
    const next = shiftCenter(moved ?? center, north, east);
    if (withinReach(center, next)) setMoved(next);
  };
  const count = activeOffsets(state).length;
  return (
    <section ref={root} className="gr-plan" data-grid="plan">
      <PlanMap
        plan={preview}
        active={state.active}
        texts={texts}
        name={name}
        address={address}
        city={city}
        source={source}
        lang={lang}
        spanKm={planSpanKm(state)}
        disabled={scan.running}
        scan={scan}
        moved={moved !== null}
        onCenterMove={moveBy}
        tools={{
          onToggle: (row, column) => setState((current) => togglePin(current, row, column)),
          onAddRing: () => setState(addRing),
          onReset: () => setState(resetPlan),
          canAddRing: canAddRing(state),
          canReset: !isFullSquare(state),
          ringAdded: state.ringAdded,
        }}
      >
        <CenterControl texts={texts} business={center} center={moved} onChange={setMoved} disabled={scan.running} lang={lang} />
      </PlanMap>
      <div className={lede ? "oml-empty gr-plan-run" : "oml-col gr-plan-run"}>
        {lede ? <p className="oml-p">{lede}</p> : null}
        <RunGrid
          {...run}
          plan={{
            size: state.size,
            spacing: state.spacing,
            request,
            count,
            onSize: (size) => setState((current) => fullPlan(size, current.spacing)),
            onSpacing: (spacing: SpacingMeters) => setState((current) => ({ ...current, spacing })),
            onScan,
          }}
        />
      </div>
    </section>
  );
}
