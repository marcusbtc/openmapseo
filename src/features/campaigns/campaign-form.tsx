"use client";

import { activeOffsets } from "@/features/grid/plan/plan";
import { KeywordSuggestions } from "@/features/keyword-suggestions/chips";
import { WhenBilling } from "@/features/credits/when-billing";
import Link from "@/ui/app/link";

import { fill } from "@/platform/i18n/fill";
import type { CampaignSetup } from "./campaign-form-setup";
import { CampaignSchedule } from "./campaign-schedule";
import { CampaignShape } from "./campaign-shape";
import { KEYWORDS_MAX } from "./keywords";
import { useCampaignForm } from "./use-campaign-form";

function businessLabel(p: CampaignSetup["profiles"][number], inactiveModel: string): string {
  const name = p.city ? `${p.name} · ${p.city}` : p.name;
  return p.inactive ? fill(inactiveModel, { name }) : name;
}

export function CampaignForm(setup: CampaignSetup) {
  const { t, initial, profiles, levels, runsPerMonth, balance, suggest } = setup;
  const form = useCampaignForm(setup);
  const { pending, profileId, inactive, keywordsText, setKeywordsText, keywords, state, level, frequency, error, toggleKeyword, pickProfile, submit } = form;
  const count = activeOffsets(state).length;
  const chosen = levels.find((option) => option.id === level) ?? levels[0]!;
  const perGrid = chosen.costByCount[count] ?? 0;
  const regularGrid = chosen.regularByCount?.[count] ?? perGrid;
  const perRun = perGrid * keywords.length;
  const perMonth = Math.ceil(perRun * runsPerMonth[frequency]);

  return (
    <form className="cp-form" onSubmit={submit} aria-busy={pending} data-campaign="form" data-business={profileId}>
      <section className="oml-card cp-section">
        {initial.id ? (
          <label className="oml-lb">
            {t.business}
            <select className="oml-in" value={profileId} onChange={(event) => pickProfile(event.target.value)} disabled={pending} data-campaign="business">
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {businessLabel(p, t.inactiveBusiness)}
                </option>
              ))}
            </select>
            {inactive ? (
              <span className="oml-hint" data-campaign="inactive-business">
                {t.inactiveHint}
              </span>
            ) : null}
          </label>
        ) : null}
        <label className="oml-lb">
          {t.keywords}
          <textarea className="oml-in cp-keywords" rows={5} value={keywordsText} onChange={(event) => setKeywordsText(event.target.value)} disabled={pending} data-campaign="keywords" />
          <span className="oml-hint">
            {t.keywordsHint} {fill(t.keywordsCount, { n: keywords.length, max: KEYWORDS_MAX })}
          </span>
        </label>
        {suggest ? <KeywordSuggestions config={{ ...suggest, profileId }} picked={keywords} onPick={toggleKeyword} disabled={pending} /> : null}
      </section>

      <CampaignShape setup={setup} form={form} />

      <CampaignSchedule setup={setup} form={form} />

      <div className="oml-card cp-section cp-save">
        <WhenBilling uses="data">
          <p className="oml-p cp-cost" data-campaign="cost" data-per-run={perRun} data-per-month={perMonth}>
            {fill(t.costPerRun, { credits: perRun, grids: keywords.length, each: perGrid, pins: count })}
            {perGrid < regularGrid ? ` (${fill(t.costRegular, { n: regularGrid * keywords.length })})` : ""}
          </p>
        </WhenBilling>
        <WhenBilling uses="data">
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
          <Link className="oml-btn3" href="/app/grid/scheduled">
            {t.cancel}
          </Link>
        </div>
      </div>
    </form>
  );
}
