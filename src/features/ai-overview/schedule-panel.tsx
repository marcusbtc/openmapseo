"use client";

import Link from "@/ui/app/link";
import { useTranslations } from "next-intl";

import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";

import type { AiCountry, MotorIa } from "./read";
import { deleteAiScheduleAction, runAiScheduleNowAction, setAiScheduleActiveAction } from "./schedule-actions";
import { ScheduleForm, type ScheduleSetup } from "./schedule-form";
import type { AiFrequency } from "./schedule-model";
import { useScheduleActions, type ScheduleActions } from "./use-schedule-actions";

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

function ScheduleStatus({ profileId, schedule, actions }: { profileId: string; schedule: ScheduleData; actions: ScheduleActions }) {
  const { confirm, setConfirm, pending, act } = actions;
  const t = useTranslations("app.aiOverview.schedule");
  return (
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
            <button type="button" className="oml-btn2 oml-sm" disabled={pending} aria-busy={pending} onClick={() => act(() => runAiScheduleNowAction(profileId, schedule.perRun), t("saved"))}>
              {t("runConfirm", { credits: schedule.perRun })}
            </button>
            <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirm(null)}>
              {t("cancel")}
            </button>
          </>
        ) : confirm === "delete" ? (
          <>
            <button type="button" className="oml-btn3 oml-sm oml-bad" disabled={pending} onClick={() => act(() => deleteAiScheduleAction(profileId), t("deleted"))}>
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
            <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={() => act(() => setAiScheduleActiveAction(profileId, !schedule.active), schedule.active ? t("pausedDone") : t("resumedDone"))}>
              {schedule.active ? t("pause") : t("resume")}
            </button>
            <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => setConfirm("delete")}>
              {t("delete")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ScheduleHistory({ history }: { history: ScheduleData["history"] }) {
  const t = useTranslations("app.aiOverview.schedule");
  const ta = useTranslations("app.aiOverview");
  return (
    <div className="oml-col" data-ai="schedule-history">
      <h3 className="oml-h3">{t("historyTitle")}</h3>
      <ul className="cx-report-list">
        {history.map((h) => (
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
  );
}

export function AiSchedulePanel({ schedule, ...setup }: { schedule: ScheduleData | null } & ScheduleSetup) {
  const t = useTranslations("app.aiOverview.schedule");
  const ta = useTranslations("app.aiOverview");
  const actions = useScheduleActions();
  const { notice } = actions;

  return (
    <section className="oml-card" aria-labelledby="ia-schedule" data-ai="schedule">
      <h2 id="ia-schedule" className="oml-h3">
        {t("title")}
      </h2>
      <p className="oml-s">{t("lede")}</p>

      {schedule ? <ScheduleStatus profileId={setup.profileId} schedule={schedule} actions={actions} /> : null}

      {notice ? (
        <p className={notice.ok ? "oml-p oml-ok" : "oml-p oml-bad"} role="status">
          {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{ta("topUp")}</Link> : null}
        </p>
      ) : null}

      <ScheduleForm schedule={schedule} setup={setup} actions={actions} />

      {schedule?.history.length ? <ScheduleHistory history={schedule.history} /> : null}
    </section>
  );
}
