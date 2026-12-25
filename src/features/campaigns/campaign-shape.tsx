"use client";

import { useMemo } from "react";

import { CenterControl } from "@/features/grid/plan/center-control";
import { shiftCenter, withinReach } from "@/features/grid/grid-center";
import { addRing, canAddRing, fullPlan, isFullSquare, planPreview, planSpanKm, resetPlan, togglePin } from "@/features/grid/plan/plan";
import { PlanMap } from "@/features/grid/plan/plan-map";
import { LevelChoice, SizeMenu, SpacingChoice } from "@/features/grid/plan/shape-controls";

import { fill } from "@/platform/i18n/fill";
import type { CampaignSetup } from "./campaign-form-setup";
import type { CampaignFormState } from "./use-campaign-form";

export function CampaignShape({ setup, form }: { setup: CampaignSetup; form: CampaignFormState }) {
  const { t, planTexts, profiles, sizes, spacings, levels, lang } = setup;
  const { pending, profileId, where, loadingMap, state, setState, level, setLevel, gridCenter, setGridCenter } = form;
  const chosenSpacing = spacings.find((option) => option.meters === state.spacing) ?? spacings[0]!;
  const sizeText = fill(t.sizeValue, { n: state.size, step: chosenSpacing.km });
  const business = where.position;
  const preview = useMemo(() => (business ? planPreview(gridCenter ?? business, state.side, state.spacing, business) : null), [business, gridCenter, state.side, state.spacing]);
  const moveBy = (north: number, east: number) => {
    if (!business) return;
    const next = shiftCenter(gridCenter ?? business, north, east);
    if (withinReach(business, next)) setGridCenter(next);
  };

  return (
    <section className="oml-card cp-section" aria-labelledby="cp-shape">
      <h2 id="cp-shape" className="oml-h3">
        {t.shapeTitle}
      </h2>
      <div className="cp-plan">
        {preview && where.position ? (
          <PlanMap
            plan={preview}
            active={state.active}
            texts={planTexts}
            name={profiles.find((p) => p.id === profileId)?.name ?? ""}
            address={where.address}
            city={where.city}
            source={where.position.source}
            lang={lang}
            spanKm={planSpanKm(state)}
            disabled={pending || loadingMap}
            moved={gridCenter !== null}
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
            <CenterControl texts={planTexts} business={where.position} center={gridCenter} onChange={setGridCenter} disabled={pending || loadingMap} lang={lang} />
          </PlanMap>
        ) : (
          <p className="oml-s" data-campaign="no-map">
            {loadingMap ? t.loadingMap : t.noMap}
          </p>
        )}
        <div className="gr-form cp-shape">
          <SizeMenu label={t.size} sizes={sizes} size={state.size} sizeText={sizeText} disabled={pending} onPick={(size) => setState((current) => fullPlan(size, current.spacing))} />
          <SpacingChoice label={t.spacing} spacings={spacings} spacing={state.spacing} disabled={pending} onPick={(spacing) => setState((current) => ({ ...current, spacing }))} />
          <LevelChoice title={t.levelTitle} levels={levels} level={level} disabled={pending} onPick={setLevel} open />
        </div>
      </div>
    </section>
  );
}
