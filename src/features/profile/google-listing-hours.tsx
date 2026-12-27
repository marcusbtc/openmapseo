"use client";

import { useTranslations } from "next-intl";

import { DAY_INTERVALS_MAX, DAYS, type Day, type Period } from "@/platform/google-business/listing";

import { DEFAULT_INTERVAL, type EditedDay, type Fields } from "./google-listing-fields";

export function HoursTable({ hours }: { hours: readonly Period[] }) {
  const t = useTranslations("app.fichaGoogle");
  const dayName = (d: Day) => t(`days.${d}`);
  const dayRow = (day: Day) => {
    const ofDay = hours.filter((p) => p.day === day);
    if (!ofDay.length) return t("closed");
    if (ofDay.length === 1 && ofDay[0].opens === "00:00" && ofDay[0].closes === "24:00") return t("allDay");
    return ofDay.map((p) => `${p.opens}–${p.closes}`).join(", ");
  };

  return (
    <dl className="fg-days">
      {DAYS.map((d) => (
        <div key={d} className="fg-day">
          <dt>{dayName(d)}</dt>
          <dd>{dayRow(d)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HoursFields({ fields, changes }: { fields: Extract<Fields, { part: "horario" }>; changes: (c: Fields) => void }) {
  const t = useTranslations("app.fichaGoogle");
  const days = fields.days;
  const swap = (day: Day, d: Partial<EditedDay>) => changes({ ...fields, days: { ...days, [day]: { ...days[day], ...d } } });
  const copyFirst = () => {
    const base = DAYS.map((d) => days[d]).find((d) => d.open);
    if (!base) return;
    const updated = { ...days };
    for (const d of DAYS) if (updated[d].open) updated[d] = { ...base, intervals: base.intervals.map((i) => ({ ...i })) };
    changes({ ...fields, days: updated });
  };

  return (
    <div className="oml-col fg-hours">
      <p className="oml-s">{t("hoursHint")}</p>
      {DAYS.map((day) => {
        const d = days[day];
        return (
          <fieldset key={day} className="fg-line-day" data-day={day}>
            <legend className="fg-name-day">{t(`days.${day}`)}</legend>
            <label className="oml-row fg-check">
              <input type="checkbox" checked={d.open} onChange={(e) => swap(day, { open: e.target.checked })} />
              <span>{d.open ? t("open") : t("closed")}</span>
            </label>
            {d.open ? (
              <label className="oml-row fg-check">
                <input type="checkbox" checked={d.allDay} onChange={(e) => swap(day, { allDay: e.target.checked })} />
                <span>{t("allDay")}</span>
              </label>
            ) : null}
            {d.open && !d.allDay ? (
              <div className="oml-col fg-intervals">
                {d.intervals.map((iv, n) => (
                  <div key={n} className="oml-row fg-interval">
                    <input
                      className="oml-in fg-time"
                      type="time"
                      required
                      aria-label={t("opensAt", { day: t(`days.${day}`) })}
                      value={iv.opens}
                      onChange={(e) => swap(day, { intervals: d.intervals.map((x, k) => (k === n ? { ...x, opens: e.target.value } : x)) })}
                    />
                    <span aria-hidden="true">–</span>
                    <input
                      className="oml-in fg-time"
                      type="time"
                      required
                      aria-label={t("closesAt", { day: t(`days.${day}`) })}
                      value={iv.closes}
                      onChange={(e) => swap(day, { intervals: d.intervals.map((x, k) => (k === n ? { ...x, closes: e.target.value } : x)) })}
                    />
                    {d.intervals.length > 1 ? (
                      <button type="button" className="oml-btn3 oml-sm" onClick={() => swap(day, { intervals: d.intervals.filter((_, k) => k !== n) })}>
                        {t("removeInterval")}
                      </button>
                    ) : null}
                  </div>
                ))}
                {d.intervals.length < DAY_INTERVALS_MAX ? (
                  <button
                    type="button"
                    className="oml-btn3 oml-sm fg-more"
                    onClick={() => swap(day, { intervals: [...d.intervals, { opens: d.intervals.at(-1)?.closes ?? DEFAULT_INTERVAL.opens, closes: DEFAULT_INTERVAL.closes }] })}
                  >
                    {t("addInterval")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </fieldset>
        );
      })}
      <button type="button" className="oml-btn3 oml-sm fg-more" onClick={copyFirst}>
        {t("copyFirst")}
      </button>
    </div>
  );
}
