"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import type { SpacingMeters } from "@/features/grid/lattice";
import type { GridLevel, PinOffset } from "@/features/grid/model";
import { activeOffsets, addRing, canAddRing, fullPlan, isFullSquare, planFrom, planPreview, planRequest, planSpanKm, resetPlan, togglePin, type PlanState } from "@/features/grid/plan";
import { PlanMap, type PlanTexts } from "@/features/grid/plan-map";
import { CenterControl } from "@/features/grid/center-control";
import { shiftCenter, withinReach } from "@/features/grid/grid-center";
import type { Center } from "@/features/grid/lattice";
import { LevelChoice, SizeMenu, SpacingChoice, type LevelOption, type SpacingOption } from "@/features/grid/shape-controls";
import { KeywordSuggestions, type SuggestConfig } from "@/features/keyword-suggestions/chips";
import { foldKey } from "@/features/keywords/types";

import { campaignPreviewAction, saveCampaignAction, type PreviewResult } from "./actions";
import { KEYWORDS_MAX, readKeywords } from "./keywords";

export type CampaignFormTexts = {
  business: string;
  keywords: string;
  keywordsHint: string;
  keywordsCount: string;
  shapeTitle: string;
  size: string;
  sizeValue: string;
  spacing: string;
  levelTitle: string;
  scheduleTitle: string;
  frequency: string;
  weekday: string;
  hour: string;
  timeZoneHint: string;
  runNow: string;
  runNowHint: string;
  costPerRun: string;
  costPerMonth: string;
  costRegular: string;
  balance: string;
  save: string;
  saving: string;
  cancel: string;
  noMap: string;
  loadingMap: string;
  errors: Record<string, string>;
  frequencies: Record<"weekly" | "biweekly" | "monthly", string>;
  weekdays: string[];
};

export type CampaignFormValue = {
  id?: string;
  profileId: string;
  keywords: string[];
  size: number;
  spacing: SpacingMeters;
  pins: PinOffset[] | null;
  level: GridLevel;
  center: Center | null;
  frequency: "weekly" | "biweekly" | "monthly";
  weekday: number;
  hour: number;
  timeZone: string;
  language: string;
};

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

export function CampaignForm({
  t,
  planTexts,
  initial,
  profiles,
  place,
  sizes,
  spacings,
  levels,
  runsPerMonth,
  balance,
  hours,
  lang,
  suggest,
}: {
  t: CampaignFormTexts;
  planTexts: PlanTexts;
  initial: CampaignFormValue;
  profiles: ReadonlyArray<{ id: string; name: string; city: string | null }>;
  place: PreviewResult;
  sizes: readonly number[];
  spacings: readonly SpacingOption[];
  levels: readonly LevelOption[];
  runsPerMonth: Record<"weekly" | "biweekly" | "monthly", number>;
  balance: string;
  hours: readonly string[];
  lang: string;
  suggest?: SuggestConfig;
}) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [profileId, setProfileId] = useState(initial.profileId);
  const [where, setWhere] = useState<PreviewResult>(place);
  const [loadingMap, setLoadingMap] = useState(false);
  const [keywordsText, setKeywordsText] = useState(initial.keywords.join("\n"));
  const [state, setState] = useState<PlanState>(() => planFrom(initial.size, initial.spacing, initial.pins));
  const [level, setLevel] = useState<GridLevel>(initial.level);
  const [gridCenter, setGridCenter] = useState<Center | null>(initial.center);
  const [frequency, setFrequency] = useState(initial.frequency);
  const [weekday, setWeekday] = useState(initial.weekday);
  const [hour, setHour] = useState(initial.hour);
  const [runNow, setRunNow] = useState(!initial.id);
  const [error, setError] = useState<string | null>(null);

  const keywords = readKeywords(keywordsText);
  const request = planRequest(state);
  const count = activeOffsets(state).length;
  const chosen = levels.find((option) => option.id === level) ?? levels[0]!;
  const perGrid = chosen.costByCount[count] ?? 0;
  const regularGrid = chosen.regularByCount?.[count] ?? perGrid;
  const perRun = perGrid * keywords.length;
  const perMonth = Math.ceil(perRun * runsPerMonth[frequency]);
  const chosenSpacing = spacings.find((option) => option.meters === state.spacing) ?? spacings[0]!;
  const sizeText = fill(t.sizeValue, { n: state.size, step: chosenSpacing.km });
  const business = where.position;
  const preview = useMemo(() => (business ? planPreview(gridCenter ?? business, state.side, state.spacing, business) : null), [business, gridCenter, state.side, state.spacing]);
  const moveBy = (north: number, east: number) => {
    if (!business) return;
    const next = shiftCenter(gridCenter ?? business, north, east);
    if (withinReach(business, next)) setGridCenter(next);
  };

  function toggleKeyword(keyword: string) {
    const key = foldKey(keyword);
    const current = readKeywords(keywordsText);
    const next = current.some((k) => foldKey(k) === key) ? current.filter((k) => foldKey(k) !== key) : [...current, keyword];
    setKeywordsText(next.join("\n"));
  }

  function pickProfile(id: string) {
    setProfileId(id);
    setGridCenter(null);
    setLoadingMap(true);
    campaignPreviewAction(id)
      .then(setWhere)
      .catch(() => setWhere({ position: null, address: null, city: null }))
      .finally(() => setLoadingMap(false));
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (keywords.length === 0) {
      setError(t.errors.keywords ?? t.errors.falhou!);
      return;
    }
    if (keywords.length > KEYWORDS_MAX) {
      setError(t.errors.too_many_keywords ?? t.errors.falhou!);
      return;
    }
    begin(async () => {
      let result: Awaited<ReturnType<typeof saveCampaignAction>>;
      try {
        result = await saveCampaignAction({
          id: initial.id,
          profileId,
          keywords: keywords.join("\n"),
          size: request.tamanho,
          pins: request.pins,
          spacingKm: request.spacingKm,
          level,
          frequency,
          weekday,
          hour,
          timeZone: initial.timeZone,
          language: initial.language,
          center: gridCenter,
          runNow: !initial.id && runNow,
        });
      } catch {
        setError(t.errors.falhou!);
        return;
      }
      if (result.ok) {
        router.push("/app/campaigns");
        router.refresh();
        return;
      }
      setError(t.errors[result.codigo] ?? t.errors.falhou!);
    });
  }

  return (
    <form className="cp-form" onSubmit={submit} aria-busy={pending} data-campaign="form">
      <section className="oml-card cp-section">
        <label className="oml-lb">
          {t.business}
          <select className="oml-in" value={profileId} onChange={(event) => pickProfile(event.target.value)} disabled={pending} data-campaign="business">
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.city ? `${p.name} · ${p.city}` : p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="oml-lb">
          {t.keywords}
          <textarea className="oml-in cp-keywords" rows={5} value={keywordsText} onChange={(event) => setKeywordsText(event.target.value)} disabled={pending} data-campaign="keywords" />
          <span className="oml-hint">
            {t.keywordsHint} {fill(t.keywordsCount, { n: keywords.length, max: KEYWORDS_MAX })}
          </span>
        </label>
        {suggest ? <KeywordSuggestions config={{ ...suggest, profileId }} picked={keywords} onPick={toggleKeyword} disabled={pending} /> : null}
      </section>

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

      <section className="oml-card cp-section" aria-labelledby="cp-when">
        <h2 id="cp-when" className="oml-h3">
          {t.scheduleTitle}
        </h2>
        <div className="oml-lb">
          <span id="cp-frequency">{t.frequency}</span>
          <div className="oml-seg cp-frequency" role="group" aria-labelledby="cp-frequency">
            {(["weekly", "biweekly", "monthly"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={frequency === option} disabled={pending} onClick={() => setFrequency(option)} data-frequency={option}>
                {t.frequencies[option]}
              </button>
            ))}
          </div>
        </div>
        <div className="cp-when">
          <label className="oml-lb cp-when-field">
            {t.weekday}
            <select className="oml-in" value={weekday} onChange={(event) => setWeekday(Number(event.target.value))} disabled={pending}>
              {t.weekdays.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb cp-when-field">
            {t.hour}
            <select className="oml-in" value={hour} onChange={(event) => setHour(Number(event.target.value))} disabled={pending}>
              {hours.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="oml-hint">{t.timeZoneHint}</p>
        {initial.id ? null : (
          <label className="cp-check">
            <input type="checkbox" checked={runNow} onChange={(event) => setRunNow(event.target.checked)} disabled={pending} data-campaign="run-now" />
            <span>
              {t.runNow}
              <span className="oml-hint">{t.runNowHint}</span>
            </span>
          </label>
        )}
      </section>

      <div className="oml-card cp-section cp-save">
        <WhenBilling>
          <p className="oml-p cp-cost" data-campaign="cost" data-per-run={perRun} data-per-month={perMonth}>
            {fill(t.costPerRun, { credits: perRun, grids: keywords.length, each: perGrid, pins: count })}
            {perGrid < regularGrid ? ` (${fill(t.costRegular, { n: regularGrid * keywords.length })})` : ""}
          </p>
        </WhenBilling>
        <WhenBilling>
          <p className="oml-s">
            {fill(t.costPerMonth, { credits: perMonth })} · {balance}
          </p>
        </WhenBilling>
        {error ? (
          <p className="oml-notice oml-inline" data-tone="bad" role="status">
            {error}
          </p>
        ) : null}
        <div className="oml-row">
          <button className="oml-btn" type="submit" disabled={pending} data-campaign="save">
            {pending ? t.saving : t.save}
          </button>
          <Link className="oml-btn3" href="/app/campaigns">
            {t.cancel}
          </Link>
        </div>
      </div>
    </form>
  );
}
