"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";

import { sendNow, buildAllNow, buildNow, saveSchedule, saveReportPassword, clearReportPassword, type ReportResult } from "@/features/reports/actions";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/features/reports/lock";
import { DAY_MAX, DAY_MIN } from "@/features/reports/schedule-inputs";
import { REPORT_LANGUAGES, type ReportLanguage } from "@/features/reports/report-period";

export type ClientView = {
  perfilId: string;
  nome: string;
  cidade: string | null;
  agenda: { emails: string; dia: number; idioma: ReportLanguage; active: boolean; next: string | null } | null;
  last: {
    id: string;
    mes: string;
    link: string;
    pdf: string;
    enviado: string | null;
    para: string | null;
    open: string | null;
    openings: number;
    erro: string | null;
    locked: boolean;
  } | null;
  defaultLanguage: ReportLanguage;
};

function Callback({ r }: { r: ReportResult | null }) {
  const t = useTranslations("app.clientReports");
  if (!r) return null;
  if (r.ok) {
    return (
      <p className="oml-s oml-ok" role="status">
        {t(`done.${r.acao}`, { n: r.n ?? 0 })}
      </p>
    );
  }
  return (
    <p className="oml-s oml-bad cx-report-error" role="alert">
      {t(`errors.${r.codigo}`)}
    </p>
  );
}

export function BuildAll({ language }: { language: ReportLanguage }) {
  const t = useTranslations("app.clientReports");
  const [result, build, building] = useActionState(buildAllNow, null);
  return (
    <form action={build} className="oml-row">
      <input type="hidden" name="idioma" value={language} />
      <Callback r={result} />
      <button type="submit" className="oml-btn" disabled={building} aria-busy={building}>
        {t("buildAll")}
      </button>
    </form>
  );
}

export function ReportClient({ c, main = false, emailOn = true }: { c: ClientView; main?: boolean; emailOn?: boolean }) {
  const t = useTranslations("app.clientReports");
  const [rAgenda, save, saving] = useActionState(saveSchedule, null);
  const [buildResult, build, building] = useActionState(buildNow, null);
  const [sendResult, send, sending] = useActionState(sendNow, null);
  const [lockResult, lock, locking] = useActionState(saveReportPassword, null);
  const [unlockResult, unlock, unlocking] = useActionState(clearReportPassword, null);
  const language = c.agenda?.idioma ?? c.defaultLanguage;
  const hasEmails = Boolean(c.agenda?.emails);
  const [open, setOpen] = useState(false);

  return (
    <section className="oml-card" aria-labelledby={`rel-${c.perfilId}`}>
      <div className="oml-row oml-sp">
        <div className="cx-report-text">
          <h3 id={`rel-${c.perfilId}`} className="oml-h3">
            {c.nome}
          </h3>
          {c.cidade ? <p className="oml-s">{c.cidade}</p> : null}
        </div>
        <span className="oml-s">{c.agenda?.active && c.agenda.next ? t("nextOn", { date: c.agenda.next }) : t("notScheduled")}</span>
      </div>

      {c.last ? (
        <div className="cx-report-last">
          <p className="oml-s">
            <span className="cx-report-strong">{t("lastReport", { month: c.last.mes })}</span>{" "}
            {c.last.enviado ? t("sentOn", { date: c.last.enviado, recipient: c.last.para ?? "" }) : t("notSent")}
            {c.last.open ? ` ${t("openedOn", { date: c.last.open, n: c.last.openings })}` : ""}
          </p>
          {c.last.erro ? <p className="oml-s oml-bad">{c.last.erro === "semEmail" ? t("errors.semEmail") : t("lastError", { error: c.last.erro })}</p> : null}
          <div className="oml-row">
            <a className="oml-btn2 oml-sm" href={c.last.link} target="_blank" rel="noopener">
              {t("open")}
            </a>
            <a className="oml-btn2 oml-sm" href={c.last.pdf} target="_blank" rel="noopener">
              {t("pdf")}
            </a>
            <form action={send}>
              <input type="hidden" name="perfilId" value={c.perfilId} />
              <input type="hidden" name="relatorioId" value={c.last.id} />
              <button type="submit" className="oml-btn2 oml-sm" disabled={sending || !hasEmails || !emailOn} title={!emailOn ? t("emailOff") : hasEmails ? undefined : t("needEmails")}>
                {sending ? t("sending") : t("sendNow")}
              </button>
            </form>
          </div>
          <Callback r={sendResult} />
          <details className="oml-fold oml-fold-line" data-report="password">
            <summary>
              {t("passwordTitle")} <span className="oml-tag">{c.last.locked ? t("passwordOn") : t("passwordOff")}</span>
            </summary>
            <form action={lock} className="cx-report-schedule-form">
              <input type="hidden" name="perfilId" value={c.perfilId} />
              <input type="hidden" name="relatorioId" value={c.last.id} />
              <label className="oml-lb">
                {c.last.locked ? t("passwordChange") : t("passwordLabel")}
                <input className="oml-in" type="password" name="password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" />
                <span className="oml-hint">{t("passwordHint", { min: PASSWORD_MIN })}</span>
              </label>
              <button type="submit" className="oml-btn2 oml-sm cx-report-loose" disabled={locking}>
                {t("passwordSave")}
              </button>
            </form>
            {c.last.locked ? (
              <form action={unlock}>
                <input type="hidden" name="perfilId" value={c.perfilId} />
                <input type="hidden" name="relatorioId" value={c.last.id} />
                <button type="submit" className="oml-btn3 oml-sm" disabled={unlocking}>
                  {t("passwordRemove")}
                </button>
              </form>
            ) : null}
            <Callback r={lockResult} />
            <Callback r={unlockResult} />
          </details>
        </div>
      ) : (
        <p className="oml-s">{t("statusNone")}</p>
      )}

      <form action={build} className="oml-row">
        <input type="hidden" name="perfilId" value={c.perfilId} />
        <input type="hidden" name="idioma" value={language} />
        <button type="submit" name="quando" value="anterior" className={main ? "oml-btn oml-sm" : "oml-btn2 oml-sm"} disabled={building}>
          {t("buildLast")}
        </button>
        <button type="submit" name="quando" value="atual" className="oml-btn3 oml-sm" disabled={building}>
          {t("buildCurrent")}
        </button>
      </form>
      <Callback r={buildResult} />

      <details className="oml-fold oml-fold-line" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{t("scheduleTitle")}</summary>
        {emailOn ? null : (
          <p className="oml-hint" role="note" data-email="off">
            {t("emailOff")}
          </p>
        )}
        <form action={save} className="cx-report-schedule-form">
          <input type="hidden" name="perfilId" value={c.perfilId} />
          <label className="oml-lb">
            {t("emailsLabel")}
            <textarea className="oml-in" name="emails" rows={2} disabled={!emailOn} defaultValue={c.agenda?.emails.split(",").join(", ") ?? ""} placeholder={t("emailsPlaceholder")} />
            <span className="oml-hint">{t("emailsHint")}</span>
          </label>
          <div className="cx-report-form-two">
            <label className="oml-lb">
              {t("dayLabel")}
              <select className="oml-in" name="dia" disabled={!emailOn} defaultValue={String(c.agenda?.dia ?? 1)}>
                {Array.from({ length: DAY_MAX - DAY_MIN + 1 }, (_, i) => DAY_MIN + i).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="oml-lb">
              {t("languageLabel")}
              <select className="oml-in" name="idioma" disabled={!emailOn} defaultValue={language}>
                {REPORT_LANGUAGES.map((i) => (
                  <option key={i} value={i}>
                    {t(`languages.${i}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="cx-report-mark">
            <input type="checkbox" name="ativo" disabled={!emailOn} defaultChecked={c.agenda?.active ?? true} />
            <span>{t("activeLabel")}</span>
          </label>
          <div className="oml-row">
            <button type="submit" className="oml-btn2 oml-sm cx-report-loose" disabled={saving || !emailOn}>
              {t("save")}
            </button>
            <Callback r={rAgenda} />
          </div>
        </form>
      </details>
    </section>
  );
}
