"use client";

import type { CampaignSetup } from "./campaign-form-setup";
import type { CampaignFormState } from "./use-campaign-form";

export function CampaignSchedule({ setup, form }: { setup: CampaignSetup; form: CampaignFormState }) {
  const { t, initial, hours } = setup;
  const { pending, frequency, setFrequency, weekday, setWeekday, hour, setHour, runNow, setRunNow } = form;

  return (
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
  );
}
