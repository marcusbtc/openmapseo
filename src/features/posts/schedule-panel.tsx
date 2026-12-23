"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";

import { publishErrorKey } from "./publish-errors";
import type { PostStatus, ScheduleView } from "./schedule-rules";
import { StatusChip } from "./status-chip";
import { dateFormatter } from "@/platform/i18n/dates";

const subscribeNever = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const serverZone = () => "";

function zoneList(current: string): string[] {
  const supported = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return supported.includes(current) || !current ? supported : [current, ...supported];
}

function formatDay(day: string, locale: string): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(Date.UTC(year, month - 1, date)));
}

function formatInstant(iso: string, locale: string, timeZone: string, withDay: boolean): string {
  const options: Intl.DateTimeFormatOptions = withDay ? { dateStyle: "medium", timeStyle: "short" } : { timeStyle: "short" };
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(iso));
  } catch {
    return dateFormatter(locale, options).format(new Date(iso));
  }
}

export type PublishTarget = { profileId: string; title?: string; text?: string };

type TargetDraft = { on: boolean; title: string; text: string };

export function SchedulePanel({
  status,
  schedule,
  connected,
  canSchedule,
  savedZone,
  pending,
  isDraft,
  profiles = [],
  ownProfile = null,
  onSchedule,
  onCancel,
}: {
  status: PostStatus;
  schedule: ScheduleView | null;
  connected: boolean;
  canSchedule: boolean;
  savedZone: string | null;
  pending: boolean;
  isDraft: boolean;
  profiles?: Array<{ id: string; name: string }>;
  ownProfile?: string | null;
  onSchedule: (time: string, timeZone: string, targets?: PublishTarget[]) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("app.calendario");
  const locale = useLocale();
  const detected = useSyncExternalStore(subscribeNever, browserZone, serverZone);
  const [time, setTime] = useState(schedule?.localTime ?? "09:00");
  const [chosenZone, setChosenZone] = useState<string | null>(null);
  const zone = chosenZone ?? schedule?.timeZone ?? savedZone ?? (detected || "UTC");
  const retry = status === "failed" || status === "paused";
  const showForm = canSchedule && connected && (status === "draft" || status === "approved" || retry);
  const zones = showForm ? zoneList(zone) : [];
  const [targets, setTargets] = useState<Record<string, TargetDraft>>(() => Object.fromEntries(profiles.map((profile) => [profile.id, { on: profile.id === ownProfile, title: "", text: "" }])));
  const chooser = showForm && (profiles.length > 1 || (profiles.length > 0 && (status === "paused" || !profiles.some((profile) => profile.id === ownProfile))));
  const chosen: PublishTarget[] = profiles
    .filter((profile) => targets[profile.id]?.on)
    .map((profile) => {
      const draft = targets[profile.id]!;
      return { profileId: profile.id, ...(draft.title.trim() ? { title: draft.title } : {}), ...(draft.text.trim() ? { text: draft.text } : {}) };
    });
  const setTarget = (id: string, change: Partial<TargetDraft>) => setTargets((current) => ({ ...current, [id]: { ...(current[id] ?? { on: false, title: "", text: "" }), ...change } }));

  return (
    <section className="oml-card ap-schedule" aria-labelledby="ap-schedule-title" data-schedule-panel={status}>
      <div className="oml-row oml-sp">
        <h2 id="ap-schedule-title" className="oml-h3">
          {t("schedule.title")}
        </h2>
        <StatusChip status={status} label={t(`status.${status}`)} />
      </div>
      {status === "scheduled" && schedule ? (
        <p className="oml-p">
          {t("schedule.scheduledFor", { date: formatDay(schedule.localDay, locale), time: schedule.localTime, zone: schedule.timeZone })}
          {schedule.attempts > 0 ? ` ${t("schedule.retrying", { time: formatInstant(schedule.nextAttemptAt, locale, schedule.timeZone, false) })}` : null}
        </p>
      ) : null}
      {status === "published" && schedule?.publishedAt ? <p className="oml-notice" data-tone="ok">{t("schedule.publishedOn", { date: formatInstant(schedule.publishedAt, locale, schedule.timeZone, true) })}</p> : null}
      {status === "failed" && schedule ? (
        <div className="oml-notice" data-tone="bad" role="alert">
          <span>
            {t("schedule.failedLede", { reason: t(`publishError.${publishErrorKey(schedule.errorCode)}`) })}
            {schedule.errorText ? ` ${t("schedule.googleSaid", { text: schedule.errorText })}` : null}
          </span>
        </div>
      ) : null}
      {status === "paused" && schedule ? (
        <div className="oml-notice" data-tone="warn" role="alert" data-paused={schedule.errorCode ?? ""}>
          <span>{t("schedule.pausedLede", { reason: t(`publishError.${publishErrorKey(schedule.errorCode)}`) })}</span>
        </div>
      ) : null}
      {!connected ? (
        <p className="oml-notice" data-tone="warn">
          <span>
            {t("schedule.connect")} <Link href="/app/connections">{t("schedule.connectLink")}</Link>
          </span>
        </p>
      ) : null}
      {showForm ? (
        <div className="oml-col ap-schedule-form">
          <div className="ap-two">
            <label className="oml-lb">
              {t("schedule.timeLabel")}
              <input className="oml-in oml-mono" type="time" value={time} disabled={pending} onChange={(event) => setTime(event.target.value)} required />
            </label>
            <label className="oml-lb">
              {t("schedule.timeZoneLabel")}
              <select className="oml-in" value={zone} disabled={pending} onChange={(event) => setChosenZone(event.target.value)}>
                {zones.map((name) => (
                  <option key={name} value={name}>
                    {name.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {chooser ? (
            <fieldset className="ap-targets" data-publish-to="">
              <legend className="oml-lb">{t("schedule.publishTo")}</legend>
              {profiles.map((profile) => {
                const draft = targets[profile.id] ?? { on: false, title: "", text: "" };
                return (
                  <div key={profile.id} className="oml-col ap-target-row">
                    <label className="ap-target">
                      <input type="checkbox" checked={draft.on} disabled={pending} onChange={(event) => setTarget(profile.id, { on: event.target.checked })} />
                      <span>{profile.name}</span>
                    </label>
                    {draft.on && isDraft ? (
                      <details className="oml-fold ap-target-edit">
                        <summary>{t("schedule.editFor", { name: profile.name })}</summary>
                        <label className="oml-lb">
                          {t("schedule.titleFor", { name: profile.name })}
                          <input className="oml-in" value={draft.title} maxLength={58} disabled={pending} onChange={(event) => setTarget(profile.id, { title: event.target.value })} />
                        </label>
                        <label className="oml-lb">
                          {t("schedule.textFor", { name: profile.name })}
                          <textarea className="oml-in" rows={3} value={draft.text} maxLength={1500} disabled={pending} onChange={(event) => setTarget(profile.id, { text: event.target.value })} />
                        </label>
                      </details>
                    ) : null}
                  </div>
                );
              })}
              <p className="oml-hint">{t("schedule.publishToHint")}</p>
            </fieldset>
          ) : null}
          <div className="oml-row">
            <button type="button" className="oml-btn2" disabled={pending || !time || (chooser && chosen.length === 0)} onClick={() => onSchedule(time, zone, chooser ? chosen : undefined)}>
              {retry ? t("schedule.againButton") : t("schedule.submitButton")}
            </button>
            {retry ? (
              <button type="button" className="oml-btn3" disabled={pending} onClick={onCancel}>
                {t("schedule.cancelButton")}
              </button>
            ) : null}
            {isDraft ? <span className="oml-hint">{t("schedule.approves")}</span> : null}
          </div>
        </div>
      ) : null}
      {status === "scheduled" && canSchedule ? (
        <div className="oml-row">
          <button type="button" className="oml-btn2" disabled={pending} onClick={onCancel}>
            {t("schedule.cancelButton")}
          </button>
        </div>
      ) : null}
      <p className="oml-hint">{t("schedule.note")}</p>
    </section>
  );
}
