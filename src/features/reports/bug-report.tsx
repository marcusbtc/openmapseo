"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useState } from "react";

import { sendBugReport, type BugResult } from "@/features/reports/bug-actions";
import { BUG_FREQUENCIES, MAX_EXTRA, MAX_BUG_REPORTS_PER_HOUR, MAX_TEXT, MIN_TEXT, BUG_SCREENS, type BugFrequency, type BugScreen } from "@/features/reports/bug-options";
import { protectedAddress } from "@/features/site/protected-email";

type Lockout = "semEmail" | "semDestino" | null;

function Form({ email, versao, lockout, outro }: { email: string; versao: string; lockout: Lockout; outro: () => void }) {
  const t = useTranslations("app.reportBug");
  const [r, send, sending] = useActionState<BugResult | null, FormData>(sendBugReport, null);
  const [oQue, setOQue] = useState("");
  const [where, setWhere] = useState<BugScreen>("dashboard");
  const [frequency, setFrequency] = useState<BugFrequency>("always");
  const [expected, setExpected] = useState("");
  const [steps, setSteps] = useState("");
  const [technical, setTechnical] = useState(true);

  if (r?.ok) {
    return (
      <section className="oml-card cx-report-done cx-bug-form" role="status">
        <div className="oml-row">
          <span className="cx-report-dot" aria-hidden="true" />
          <h2 className="oml-h3">{t("doneTitle")}</h2>
        </div>
        <p className="oml-s">{t.rich("doneText", { email, address: protectedAddress })}</p>
        <button type="button" className="oml-btn2 oml-sm cx-report-loose" onClick={outro}>
          {t("another")}
        </button>
      </section>
    );
  }

  const error = r && !r.ok ? t(`errors.${r.codigo}`, { min: MIN_TEXT, max: MAX_BUG_REPORTS_PER_HOUR }) : null;

  return (
    <form
      className="oml-card cx-bug-form"
      aria-label={t("formLabel")}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => send(data));
      }}
    >
      {lockout ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t(`errors.${lockout}`)}
        </p>
      ) : null}
      <label className="oml-lb">
        {t("whatLabel")}
        <textarea className="oml-in" name="oQue" rows={4} required minLength={MIN_TEXT} maxLength={MAX_TEXT} placeholder={t("whatPlaceholder")} value={oQue} onChange={(e) => setOQue(e.target.value)} />
      </label>
      <div className="cx-report-form-two">
        <label className="oml-lb">
          {t("whereLabel")}
          <select className="oml-in" name="onde" value={where} onChange={(e) => setWhere(e.target.value as BugScreen)}>
            {BUG_SCREENS.map((id) => (
              <option key={id} value={id}>
                {t(`where.${id}`)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="oml-lb">
          <legend>{t("oftenLabel")}</legend>
          <div className="oml-seg cx-report-options">
            {BUG_FREQUENCIES.map((id) => (
              <label key={id} className="cx-report-option">
                <input type="radio" name="frequencia" value={id} checked={frequency === id} onChange={() => setFrequency(id)} />
                <span>{t(`often.${id}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <details className="oml-fold oml-fold-line">
        <summary>{t("moreLabel")}</summary>
        <div className="oml-col">
          <label className="oml-lb">
            {t("expectedLabel")}
            <textarea className="oml-in" name="esperado" rows={2} maxLength={MAX_EXTRA} placeholder={t("expectedPlaceholder")} value={expected} onChange={(e) => setExpected(e.target.value)} />
          </label>
          <label className="oml-lb">
            {t("stepsLabel")}
            <textarea className="oml-in" name="passos" rows={3} maxLength={MAX_EXTRA} placeholder={t("stepsPlaceholder")} value={steps} onChange={(e) => setSteps(e.target.value)} />
            <span className="oml-hint">{t("stepsHint")}</span>
          </label>
        </div>
      </details>
      <label className="cx-report-mark">
        <input type="checkbox" name="tecnico" checked={technical} onChange={(e) => setTechnical(e.target.checked)} />
        <span className="oml-col cx-report-text">
          <span>{t("techLabel")}</span>
          <span className="oml-s">{t("techHint", { version: versao })}</span>
        </span>
      </label>
      {error ? (
        <p className="oml-p oml-bad cx-report-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cx-tool-run">
        <button type="submit" className="oml-btn" disabled={sending || lockout !== null}>
          {sending ? t("sending") : t("send")}
        </button>
        <p className="oml-s">{t.rich("replyTo", { email, address: protectedAddress })}</p>
      </div>
    </form>
  );
}

export function BugReport({ email, versao, lockout }: { email: string; versao: string; lockout: Lockout }) {
  const [run, setRound] = useState(0);
  return <Form key={run} email={email} versao={versao} lockout={lockout} outro={() => setRound((n) => n + 1)} />;
}
