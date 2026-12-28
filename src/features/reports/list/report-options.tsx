"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef } from "react";

import Link from "@/ui/app/link";
import { useAnswer } from "@/ui/state/use-work";
import { useCanWrite } from "@/ui/app/writer";

import { buildNow, clearReportPassword, saveClientView, saveReportPassword, saveSchedule } from "../actions";
import { PASSWORD_MAX, PASSWORD_MIN } from "../shared-report/password-length";
import { ReportCallback } from "../report-callback";
import type { ReportRow } from "./report-list-model";
import { REPORT_LANGUAGES } from "../monthly/report-period";
import type { ReportPart } from "../shared-report/report-story";
import { refusedEmails } from "../monthly/refused-emails";
import { DAY_MAX, DAY_MIN } from "../monthly/schedule-inputs";

const PART_SCREEN: Record<ReportPart, string> = { insights: "/app/insights", grid: "/app/grid", reviews: "/app/reviews", health: "/app/health", posts: "/app/posts", ai: "/app/ai-overview" };
const DAYS = Array.from({ length: DAY_MAX - DAY_MIN + 1 }, (_, index) => DAY_MIN + index);

type SectionProps = { row: ReportRow; emailOn: boolean };

function Profile({ row, report = false }: { row: ReportRow; report?: boolean }) {
  return (
    <>
      <input type="hidden" name="perfilId" value={row.id} />
      {report && row.report ? <input type="hidden" name="relatorioId" value={row.report.id} /> : null}
    </>
  );
}

function ClientViewChoice({ row }: { row: ReportRow }) {
  const t = useTranslations("app.clientReports");
  const [result, save, saving] = useAnswer(saveClientView, null);
  return (
    <section className="rl-option">
      <h3 className="oml-h3">{t("view.title")}</h3>
      <form action={save}>
        <Profile row={row} />
        <input type="hidden" name="idioma" value={row.language} />
        <div className="oml-seg" role="group" aria-label={t("view.title")}>
          <button type="submit" name="view" value="all" aria-pressed={!row.hideNext} disabled={saving}>
            {t("view.all")}
          </button>
          <button type="submit" name="view" value="client" aria-pressed={row.hideNext} disabled={saving}>
            {t("view.client")}
          </button>
        </div>
      </form>
      <p className="oml-s">
        {t(row.hideNext ? "view.clientHint" : "view.allHint")} {t("view.link")}
      </p>
      <ReportCallback result={result} />
    </section>
  );
}

function MonthlySending({ row, emailOn }: SectionProps) {
  const t = useTranslations("app.clientReports");
  const [saved, save, saving, keepSchedule] = useAnswer(saveSchedule, null);
  const emails = row.schedule?.emails.split(",").filter(Boolean).join(", ") ?? "";
  return (
    <section className="rl-option">
      <h3 className="oml-h3">{t("scheduleTitle")}</h3>
      {emailOn ? null : (
        <p className="oml-hint" role="note" data-email="off">
          {t("emailOff")}
        </p>
      )}
      <form action={save} onReset={keepSchedule} className="oml-form" data-report="schedule">
        <Profile row={row} />
        <label className="oml-lb">
          {t("emailsLabel")}
          <textarea className="oml-in" name="emails" rows={2} disabled={!emailOn} defaultValue={emails} placeholder={t("emailsPlaceholder")} />
          <span className="oml-hint">{t("emailsHint")}</span>
        </label>
        <div className="rl-two">
          <label className="oml-lb">
            {t("dayLabel")}
            <select className="oml-in" name="dia" disabled={!emailOn} defaultValue={String(row.schedule?.day ?? DAY_MIN)}>
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <label className="oml-lb">
            {t("languageLabel")}
            <select className="oml-in" name="idioma" disabled={!emailOn} defaultValue={row.language}>
              {REPORT_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {t(`languages.${language}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="rl-check">
          <input type="checkbox" name="ativo" disabled={!emailOn} defaultChecked={row.schedule?.emails ? row.schedule.active : true} />
          <span>{t("activeLabel")}</span>
        </label>
        <div className="oml-row">
          {row.report && emailOn ? (
            <button type="submit" name="send" value={row.report.id} className="oml-btn oml-sm" disabled={saving}>
              {saving ? t("sending") : t("sendNow")}
            </button>
          ) : null}
          <button type="submit" className="oml-btn2 oml-sm" disabled={saving || !emailOn}>
            {t("save")}
          </button>
          {row.report && emailOn ? <span className="oml-s">{t("sendOnce")}</span> : null}
          <ReportCallback result={saved} />
        </div>
      </form>
      {row.report?.error ? <SendError error={row.report.error} /> : null}
    </section>
  );
}

function SendError({ error }: { error: string }) {
  const t = useTranslations("app.clientReports");
  const refused = refusedEmails(error);
  if (refused) return <p className="oml-s oml-bad">{t("refused", { emails: refused })}</p>;
  return <p className="oml-s oml-bad">{error === "semEmail" ? t("errors.semEmail") : t("lastError", { error })}</p>;
}

function LinkPassword({ row }: { row: ReportRow }) {
  const t = useTranslations("app.clientReports");
  const [locked, lock, locking, keepPassword] = useAnswer(saveReportPassword, null);
  const [unlocked, unlock, unlocking] = useAnswer(clearReportPassword, null);
  if (!row.report) return null;
  return (
    <details className="oml-fold oml-fold-line" data-report="password">
      <summary>
        {t("passwordTitle")} <span className="oml-tag">{row.report.locked ? t("passwordOn") : t("passwordOff")}</span>
      </summary>
      <form action={lock} onReset={keepPassword} className="oml-form">
        <Profile row={row} report />
        <label className="oml-lb">
          {row.report.locked ? t("passwordChange") : t("passwordLabel")}
          <input className="oml-in" type="password" name="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" />
          <span className="oml-hint">{t("passwordHint", { min: PASSWORD_MIN })}</span>
        </label>
        <div className="oml-row">
          <button type="submit" className="oml-btn2 oml-sm" disabled={locking}>
            {t("passwordSave")}
          </button>
          <ReportCallback result={locked} />
        </div>
      </form>
      {row.report.locked ? (
        <form action={unlock}>
          <Profile row={row} report />
          <button type="submit" className="oml-btn3 oml-sm" disabled={unlocking}>
            {t("passwordRemove")}
          </button>
        </form>
      ) : null}
      <ReportCallback result={unlocked} />
    </details>
  );
}

function OtherMonths({ row }: { row: ReportRow }) {
  const t = useTranslations("app.clientReports");
  const [built, build, building] = useAnswer(buildNow, null);
  return (
    <details className="oml-fold oml-fold-line" data-report="months">
      <summary>{t("months")}</summary>
      {row.months.length ? (
        <ul className="rl-months">
          {row.months.map((month) => (
            <li key={month.id}>
              <span>{month.label}</span>
              <a className="oml-btn3 oml-sm" href={month.page} target="_blank" rel="noopener">
                {t("open")}
              </a>
              <a className="oml-btn3 oml-sm" href={month.pdf} target="_blank" rel="noopener">
                {t("pdf")}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <form action={build} className="oml-row">
        <Profile row={row} />
        <input type="hidden" name="idioma" value={row.language} />
        <button type="submit" name="quando" value="anterior" className="oml-btn2 oml-sm" disabled={building}>
          {row.report ? t("rebuild") : t("buildLast")}
        </button>
        <button type="submit" name="quando" value="atual" className="oml-btn2 oml-sm" disabled={building}>
          {t("buildCurrent")}
        </button>
      </form>
      <ReportCallback result={built} />
    </details>
  );
}

export function ReportOptionsBody({ row, month, emailOn }: SectionProps & { month: string }) {
  const t = useTranslations("app.clientReports");
  return (
    <>
      {row.missing.length ? (
        <p className="oml-s rl-gaps">
          {t("missingParts", { month })}
          {row.missing.map((part) => (
            <Link key={part} href={`${PART_SCREEN[part]}?business=${encodeURIComponent(row.id)}`}>
              {t(`parts.${part}`)}
            </Link>
          ))}
        </p>
      ) : null}
      <ClientViewChoice row={row} />
      <MonthlySending row={row} emailOn={emailOn} />
      <LinkPassword row={row} />
      <OtherMonths row={row} />
    </>
  );
}

export function ReportOptions({ row, month, emailOn }: SectionProps & { month: string }) {
  const canWrite = useCanWrite();
  const t = useTranslations("app.clientReports");
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!canWrite) return null;
  function openSending() {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>("[name=emails]")?.focus();
  }
  return (
    <>
      {row.report && emailOn ? (
        <button type="button" className="oml-btn2 oml-sm" aria-label={`${t("send")}: ${row.name}`} onClick={openSending}>
          {t("send")}
        </button>
      ) : null}
      <button type="button" className="oml-btn3 oml-sm" aria-label={`${t("options")}: ${row.name}`} onClick={() => dialog.current?.showModal()}>
        {t("options")}
      </button>
      <dialog ref={dialog} className="oml-dialog rl-dialog" aria-labelledby={title}>
        <div className="oml-dialog-head">
          <h2 className="oml-h2" id={title}>
            {row.name}
          </h2>
          <button type="button" className="oml-btn3" onClick={() => dialog.current?.close()} aria-label={t("close")}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <ReportOptionsBody row={row} month={month} emailOn={emailOn} />
      </dialog>
    </>
  );
}
