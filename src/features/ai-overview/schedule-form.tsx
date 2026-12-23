"use client";

import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";

import { discounted, type Discount } from "@/features/billing/discount";
import { engineRunCost } from "@/features/ai-overview/engine-cost";
import { WhenBilling } from "@/features/billing/when-billing";

import { AI_COUNTRIES, AI_ENGINES, MAX_SEARCHES, clearSearches, type AiCountry, type MotorIa } from "./read";
import { saveAiScheduleAction } from "./schedule-actions";
import { AI_FREQUENCIES, type AiFrequency } from "./schedule-model";
import type { ScheduleData } from "./schedule-panel";
import type { ScheduleActions } from "./use-schedule-actions";

export type ScheduleSetup = {
  profileId: string;
  initialSearches: string[];
  initialEngines: MotorIa[];
  initialCountry: AiCountry;
  enginePrice: Record<MotorIa, number>;
  gridCost?: number;
  discount?: Discount | null;
  weekdays: string[];
  hours: string[];
  defaultTimeZone: string;
};

const RUNS_PER_MONTH: Record<AiFrequency, number> = { weekly: 52 / 12, monthly: 1 };

const subscribeNever = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function ScheduleForm({ schedule, setup, actions }: { schedule: ScheduleData | null; setup: ScheduleSetup; actions: ScheduleActions }) {
  const { profileId, initialSearches, initialEngines, initialCountry, enginePrice, gridCost = 0, discount = null, weekdays, hours, defaultTimeZone } = setup;
  const { act, pending } = actions;
  const t = useTranslations("app.aiOverview.schedule");
  const ta = useTranslations("app.aiOverview");
  const [text, setText] = useState((schedule?.searches ?? initialSearches).join("\n"));
  const [engines, setEngines] = useState<MotorIa[]>(schedule?.engines ?? (initialEngines.length ? initialEngines : [...AI_ENGINES]));
  const [country, setCountry] = useState<AiCountry>(schedule?.country ?? initialCountry);
  const [frequency, setFrequency] = useState<AiFrequency>(schedule?.frequency ?? "weekly");
  const [weekday, setWeekday] = useState(schedule?.weekday ?? 1);
  const [hour, setHour] = useState(schedule?.hour ?? 9);

  const searches = clearSearches(text.split("\n"));
  const perRun = engineRunCost(searches.length, engines, enginePrice, discount) + discounted(gridCost, discount);
  const perMonth = Math.ceil(perRun * RUNS_PER_MONTH[frequency]);
  const detectedZone = useSyncExternalStore(subscribeNever, browserZone, () => defaultTimeZone);
  const timeZone = schedule?.timeZone ?? (detectedZone || defaultTimeZone);

  const toggle = (m: MotorIa) => setEngines((current) => (current.includes(m) ? current.filter((x) => x !== m) : AI_ENGINES.filter((x) => x === m || current.includes(x))));

  const save = () => act(() => saveAiScheduleAction(profileId, { searches, engines, country, frequency, weekday, hour, timeZone }), t("saved"));

  return (
    <details className="oml-fold oml-fold-line" open={!schedule}>
      <summary>{schedule ? t("edit") : t("setUp")}</summary>
      <div className="oml-form">
        <label className="oml-lb">
          {ta("searchesLabel")}
          <textarea className="oml-in" rows={Math.min(MAX_SEARCHES, Math.max(3, searches.length + 1))} value={text} onChange={(e) => setText(e.target.value)} placeholder={ta("searchesPlaceholder")} />
          <span className="oml-hint">{ta("formLede", { max: MAX_SEARCHES })}</span>
        </label>
        <fieldset className="oml-lb">
          <legend>{ta("enginesLabel")}</legend>
          <div className="cx-tool-marks">
            {AI_ENGINES.map((m) => (
              <label key={m} className="cx-report-mark">
                <input type="checkbox" checked={engines.includes(m)} onChange={() => toggle(m)} />
                <span>{ta(`engines.${m}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="oml-g3">
          <label className="oml-lb">
            {ta("countryLabel")}
            <select className="oml-in" value={country} onChange={(e) => setCountry(e.target.value as AiCountry)}>
              {(Object.keys(AI_COUNTRIES) as AiCountry[]).map((p) => (
                <option key={p} value={p}>
                  {ta(`countries.${p}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {t("frequency")}
            <select className="oml-in" value={frequency} onChange={(e) => setFrequency(e.target.value as AiFrequency)}>
              {AI_FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {t(`frequencies.${f}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {t("weekday")}
            <select className="oml-in" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
              {weekdays.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {t("hour")}
            <select className="oml-in" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
              {hours.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="oml-s" data-ai="schedule-price">
          {t("estimate", { searches: searches.length, engines: engines.length, perRun, perMonth })}
          <WhenBilling>{schedule?.grid ? ` ${t("estimateGrid")}` : null}</WhenBilling>
        </p>
        <p className="oml-hint">{t("timeZoneHint", { zone: timeZone })}</p>
        <div className="oml-row">
          <button type="button" className="oml-btn2" onClick={save} disabled={pending || !searches.length || !engines.length} aria-busy={pending}>
            {schedule ? t("saveChanges") : t("save")}
          </button>
        </div>
      </div>
    </details>
  );
}
