"use client";

import Link from "@/ui/app/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import type { Discount } from "@/platform/selling/discount";
import { engineRunCost } from "@/features/ai-overview/engine-cost";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { AI_COUNTRIES, GRID_ENGINES, type AiCountry, type GridEngine } from "@/features/ai-overview/read";
import { SPACING_METERS, type SpacingMeters } from "@/features/grid/lattice";
import { useWork } from "@/ui/state/use-work";

import { runAiGridAction, scheduleAiGridAction } from "./actions";
import { AI_GRID_SIZES, MAX_PROMPT_LENGTH, type AiGridSize } from "./model";
import type { AccountAiGridResult } from "./store";

type Notice = { ok: boolean; text: string; balance?: boolean };

export type GridFormProps = {
  profileId: string;
  prompts: string[];
  initialPrompt: string;
  initialEngines: GridEngine[];
  initialCountry: AiCountry;
  enginePrice: Record<GridEngine, number>;
  discount: Discount | null;
  balance: number;
  configured: boolean;
  hasPosition: boolean;
  schedule: { exists: boolean; gridPrompt: string | null };
};

function newKey(): string {
  return `g${crypto.randomUUID().replace(/-/g, "")}`;
}

function GridSchedule({ schedule, cost, pending, ready, onRepeat }: { schedule: GridFormProps["schedule"]; cost: number; pending: boolean; ready: boolean; onRepeat: (on: boolean) => void }) {
  const t = useTranslations("app.aiGrid");
  return (
    <>
      {schedule.exists ? (
        <div className="oml-row">
          <button type="button" className="oml-btn3 oml-sm oml-wrap" disabled={pending || !ready} onClick={() => onRepeat(true)} data-ai="grid-schedule">
            {t("scheduleAdd", { credits: cost })}
          </button>
          {schedule.gridPrompt ? (
            <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => onRepeat(false)}>
              {t("scheduleRemove")}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="oml-hint">
          {t("scheduleNone")} <Link href="/app/ai-overview">{t("scheduleLink")}</Link>
        </p>
      )}
      {schedule.gridPrompt ? <p className="oml-s">{t("scheduleCurrent", { prompt: schedule.gridPrompt })}</p> : null}
    </>
  );
}

export function AiGridForm(props: GridFormProps) {
  const t = useTranslations("app.aiGrid");
  const ta = useTranslations("app.aiOverview");
  const [prompt, setPrompt] = useState(props.initialPrompt);
  const [engines, setEngines] = useState<GridEngine[]>(props.initialEngines.length ? props.initialEngines : ["ai_mode"]);
  const [size, setSize] = useState<AiGridSize>(3);
  const [spacing, setSpacing] = useState<SpacingMeters>(1_000);
  const [country, setCountry] = useState<AiCountry>(props.initialCountry);
  const [pending, start] = useWork();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);

  const points = size * size;
  const cost = engineRunCost(points, engines, props.enginePrice, props.discount);
  const clean = prompt.trim();
  const can = props.configured && props.hasPosition && clean.length >= 3 && engines.length > 0 && !pending;

  const toggle = (engine: GridEngine) => setEngines((current) => (current.includes(engine) ? current.filter((e) => e !== engine) : GRID_ENGINES.filter((e) => e === engine || current.includes(e))));

  function explain(r: AccountAiGridResult): Notice {
    if (r.ok) return r.repeated ? { ok: true, text: ta("doneRepeated") } : { ok: true, text: t("done", { answers: r.answers, saiv: r.saiv, credits: r.charged, failed: r.failed }) };
    if (r.code === "balance") return { ok: false, text: ta("errorBalance", { balance: r.balance, cost: r.cost }), balance: true };
    if (r.code === "confirm") return { ok: false, text: ta("errorPrice", { cost: r.cost }) };
    return { ok: false, text: t(`errors.${r.code}`) };
  }

  function run() {
    if (!can) return;
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    start(async () => {
      try {
        const r = await runAiGridAction({ profileId: props.profileId, prompt: clean, engines, size, spacing, country, key: used, confirmedCost: cost });
        key.current = null;
        setNotice(explain(r));
      } catch {
        setNotice({ ok: false, text: ta("errorApi") });
      }
    });
  }

  function repeat(on: boolean) {
    start(async () => {
      try {
        const r = await scheduleAiGridAction(props.profileId, on ? { prompt: clean, engines, size, spacing } : null);
        setNotice(r.ok ? { ok: true, text: on ? t("scheduleOn") : t("scheduleOff") } : { ok: false, text: t(`errors.${r.code}`) });
      } catch {
        setNotice({ ok: false, text: ta("errorApi") });
      }
    });
  }

  return (
    <section className="oml-card" aria-labelledby="ai-grid-form" data-ai="grid-form">
      <h2 id="ai-grid-form" className="oml-h3">
        {t("formTitle")}
      </h2>
      <div className="oml-form">
        {!props.configured ? (
          <p className="oml-notice" data-tone="warn" role="note">
            {ta("errorNoAccess")}
          </p>
        ) : null}
        {!props.hasPosition ? (
          <p className="oml-notice" data-tone="warn" role="note">
            {t("errors.no_position")}
          </p>
        ) : null}
        <label className="oml-lb">
          {t("promptLabel")}
          <input className="oml-in" list="ai-grid-prompts" maxLength={MAX_PROMPT_LENGTH} value={prompt} placeholder={t("promptPlaceholder")} onChange={(e) => setPrompt(e.target.value)} />
          <datalist id="ai-grid-prompts">
            {props.prompts.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <span className="oml-hint">
            {props.prompts.length ? t("promptHint", { n: props.prompts.length }) : t("promptHintEmpty")} <Link href="/app/ai-overview/prompts">{t("promptLink")}</Link>
          </span>
        </label>
        <fieldset className="oml-lb">
          <legend>{ta("enginesLabel")}</legend>
          <div className="cx-tool-marks">
            {GRID_ENGINES.map((engine) => (
              <label key={engine} className="cx-report-mark">
                <input type="checkbox" checked={engines.includes(engine)} onChange={() => toggle(engine)} />
                <span>{t("engineLine", { engine: ta(`engines.${engine}`), credits: props.enginePrice[engine] })}</span>
              </label>
            ))}
          </div>
          <span className="oml-hint">{t("enginesHint")}</span>
        </fieldset>
        <div className="oml-g3">
          <label className="oml-lb">
            {t("sizeLabel")}
            <select className="oml-in" value={size} onChange={(e) => setSize(Number(e.target.value) as AiGridSize)}>
              {AI_GRID_SIZES.map((s) => (
                <option key={s} value={s}>
                  {t("sizeOption", { n: s, points: s * s })}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {t("spacingLabel")}
            <select className="oml-in" value={spacing} onChange={(e) => setSpacing(Number(e.target.value) as SpacingMeters)}>
              {SPACING_METERS.map((m) => (
                <option key={m} value={m}>
                  {t("spacingOption", { km: m / 1000 })}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {ta("countryLabel")}
            <select className="oml-in" value={country} onChange={(e) => setCountry(e.target.value as AiCountry)}>
              {(Object.keys(AI_COUNTRIES) as AiCountry[]).map((c) => (
                <option key={c} value={c}>
                  {ta(`countries.${c}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="cx-tool-run">
          <button type="button" className="oml-btn" onClick={run} disabled={!can} aria-busy={pending} data-ai="grid-run">
            {pending ? ta("running") : t("run", { credits: cost })}
          </button>
          <WhenBilling uses="data">
            <p className="oml-s">
              {t("cost", { points, engines: engines.length, cost })} · {ta("balance", { balance: props.balance })}
            </p>
          </WhenBilling>
        </div>
        {pending ? <p className="oml-s">{t("runningNote")}</p> : null}
        <GridSchedule schedule={props.schedule} cost={cost} pending={pending} ready={clean.length >= 3 && engines.length > 0} onRepeat={repeat} />
        {notice ? (
          <p className={notice.ok ? "oml-p oml-ok" : "oml-p oml-bad cx-report-error"} role="status">
            {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{ta("topUp")}</Link> : null}
          </p>
        ) : null}
      </div>
    </section>
  );
}
