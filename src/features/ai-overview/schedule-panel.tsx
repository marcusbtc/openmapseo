"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";

import { discounted, type Discount } from "@/features/billing/discount";
import { engineRunCost } from "@/features/ai-overview/engine-cost";
import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";

import { AI_COUNTRIES, AI_ENGINES, MAX_SEARCHES, clearSearches, type AiCountry, type MotorIa } from "./read";
import { deleteAiScheduleAction, runAiScheduleNowAction, saveAiScheduleAction, setAiScheduleActiveAction, type ScheduleActionResult } from "./schedule-actions";
import { AI_FREQUENCIES, type AiFrequency } from "./schedule-model";

export type ScheduleData = {
  searches: string[];
  engines: MotorIa[];
  country: AiCountry;
  frequency: AiFrequency;
  weekday: number;
  hour: number;
  timeZone: string;
  active: boolean;
  next: string;
  when: string;
  last: string | null;
  lastStatus: string | null;
  perRun: number;
  perMonth: number;
  grid: { prompt: string; size: number } | null;
  history: Array<{ round: string; at: string; checked: number; cited: number; percent: number | null; change: number | null }>;
};

type Notice = { ok: boolean; text: string; balance?: boolean } | null;

const RUNS_PER_MONTH: Record<AiFrequency, number> = { weekly: 52 / 12, monthly: 1 };

const subscribeNever = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function AiSchedulePanel({
  schedule,
  initialSearches,
  initialEngines,
  initialCountry,
  enginePrice,
  gridCost = 0,
  discount = null,
  weekdays,
  hours,
  defaultTimeZone,
}: {
  schedule: ScheduleData | null;
  initialSearches: string[];
  initialEngines: MotorIa[];
  initialCountry: AiCountry;
  enginePrice: Record<MotorIa, number>;
  gridCost?: number;
  discount?: Discount | null;
  weekdays: string[];
  hours: string[];
  defaultTimeZone: string;
}) {
  const t = useTranslations("app.aiOverview.schedule");
  const ta = useTranslations("app.aiOverview");
  const [text, setText] = useState((schedule?.searches ?? initialSearches).join("\n"));
  const [engines, setEngines] = useState<MotorIa[]>(schedule?.engines ?? (initialEngines.length ? initialEngines : [...AI_ENGINES]));
  const [country, setCountry] = useState<AiCountry>(schedule?.country ?? initialCountry);
  const [frequency, setFrequency] = useState<AiFrequency>(schedule?.frequency ?? "weekly");
  const [weekday, setWeekday] = useState(schedule?.weekday ?? 1);
  const [hour, setHour] = useState(schedule?.hour ?? 9);
  const [confirm, setConfirm] = useState<"run" | "delete" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const searches = clearSearches(text.split("\n"));
  const perRun = engineRunCost(searches.length, engines, enginePrice, discount) + discounted(gridCost, discount);
  const perMonth = Math.ceil(perRun * RUNS_PER_MONTH[frequency]);
  const detectedZone = useSyncExternalStore(subscribeNever, browserZone, () => defaultTimeZone);
  const timeZone = schedule?.timeZone ?? (detectedZone || defaultTimeZone);

  const toggle = (m: MotorIa) => setEngines((current) => (current.includes(m) ? current.filter((x) => x !== m) : AI_ENGINES.filter((x) => x === m || current.includes(x))));

  const explain = (r: ScheduleActionResult, done: string): Notice => {
    if (r.ok) return { ok: true, text: r.done !== undefined ? ta("done", { done: r.done, cited: r.cited ?? 0, credits: r.charged ?? 0 }) : done };
    if (r.code === "balance") return { ok: false, text: ta("errorBalance", { balance: r.balance ?? 0, cost: r.cost ?? 0 }), balance: true };
    if (r.code === "price") return { ok: false, text: ta("errorPrice", { cost: r.cost ?? 0 }) };
    return { ok: false, text: t(`errors.${r.code}`) };
  };
  const act = (run: () => Promise<ScheduleActionResult>, done: string) =>
    start(async () => {
      setConfirm(null);
      try {
        setNotice(explain(await run(), done));
      } catch {
        setNotice({ ok: false, text: t("errors.failed") });
      }
    });

  const save = () => act(() => saveAiScheduleAction({ searches, engines, country, frequency, weekday, hour, timeZone }), t("saved"));

  return (
    <section className="oml-card" aria-labelledby="ia-schedule" data-ai="schedule">
      <h2 id="ia-schedule" className="oml-h3">
        {t("title")}
      </h2>
      <p className="oml-s">{t("lede")}</p>

      {schedule ? (
        <div className="oml-col" data-ai={schedule.active ? "schedule-active" : "schedule-paused"}>
          <p className="oml-p">
            <span className="oml-tag">{schedule.active ? t("active") : t("paused")}</span> {schedule.when}
            {schedule.active ? ` · ${t("next", { when: schedule.next })}` : null}
          </p>
          <p className="oml-s">
            <WhenBilling>
              {t("price", { perRun: schedule.perRun, perMonth: schedule.perMonth })}
              {schedule.last ? " · " : null}
            </WhenBilling>
            {schedule.last ? t("last", { when: schedule.last, status: schedule.lastStatus ?? "none" }) : null}
          </p>
          {schedule.grid ? (
            <p className="oml-s" data-ai="schedule-grid">
              {t("gridLine", { prompt: schedule.grid.prompt, size: schedule.grid.size })} <Link href="/app/ai-overview/grid">{t("gridLink")}</Link>
            </p>
          ) : null}
          <div className="oml-row">
            {confirm === "run" ? (
              <>
                <button type="button" className="oml-btn2 oml-sm" disabled={pending} aria-busy={pending} onClick={() => act(() => runAiScheduleNowAction(schedule.perRun), t("saved"))}>
                  {t("runConfirm", { credits: schedule.perRun })}
                </button>
                <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirm(null)}>
                  {t("cancel")}
                </button>
              </>
            ) : confirm === "delete" ? (
              <>
                <button type="button" className="oml-btn3 oml-sm oml-bad" disabled={pending} onClick={() => act(() => deleteAiScheduleAction(), t("deleted"))}>
                  {t("deleteConfirm")}
                </button>
                <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirm(null)}>
                  {t("cancel")}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={() => setConfirm("run")}>
                  {t("runNow", { credits: schedule.perRun })}
                </button>
                <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={() => act(() => setAiScheduleActiveAction(!schedule.active), schedule.active ? t("pausedDone") : t("resumedDone"))}>
                  {schedule.active ? t("pause") : t("resume")}
                </button>
                <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirm("delete")}>
                  {t("delete")}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className={notice.ok ? "oml-p oml-ok" : "oml-p oml-bad"} role="status">
          {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{ta("topUp")}</Link> : null}
        </p>
      ) : null}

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

      {schedule?.history.length ? (
        <div className="oml-col" data-ai="schedule-history">
          <h3 className="oml-h3">{t("historyTitle")}</h3>
          <ul className="cx-report-list">
            {schedule.history.map((h) => (
              <li key={h.round} className="oml-li">
                <span className="oml-s">{h.at}</span>
                <span className="oml-s">
                  {ta("trendRow", { n: h.cited, total: h.checked })}
                  {h.percent !== null ? ` · ${h.percent}%` : null}
                  {h.change !== null && h.change !== 0 ? (
                    <span className={h.change > 0 ? "oml-ok" : "oml-bad"}> · {t("change", { change: `${h.change > 0 ? "+" : "−"}${Math.abs(h.change)}` })}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
