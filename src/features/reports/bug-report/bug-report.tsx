"use client";

import { Check, ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { startTransition, useState } from "react";

import { sendBugReport, type BugResult } from "@/features/reports/bug-report/bug-actions";
import { BUG_FREQUENCIES, BUG_SCREENS, MAX_BUG_REPORTS_PER_HOUR, MAX_EXTRA, MAX_TEXT, MIN_TEXT, pathOfScreen, type BugFrequency, type BugScreen } from "@/features/reports/bug-report/bug-options";
import { BugTicket, type TechnicalDetails } from "@/features/reports/bug-report/bug-ticket";
import { firstImage, useScreenshot } from "@/features/reports/bug-report/use-screenshot";
import { protectedAddress } from "@/features/site/protected-email";
import Link from "@/ui/app/link";
import { useCanOpen } from "@/ui/app/opens";
import { useAnswer } from "@/ui/state/use-work";

type Lockout = "semEmail" | "semDestino" | null;

type BugReportProps = { email: string; details: TechnicalDetails; origin: BugScreen | null; lockout: Lockout };

async function sendOrFail(previous: BugResult | null, data: FormData): Promise<BugResult> {
  try {
    return await sendBugReport(previous, data);
  } catch {
    return { ok: false, code: "falhou" };
  }
}

function Sent({ email, origin, again }: { email: string; origin: BugScreen | null; again: () => void }) {
  const t = useTranslations("app.reportBug");
  const back = useCanOpen()(pathOfScreen(origin)) ? origin : null;
  return (
    <section className="bug-sent" role="status">
      <span className="bug-sent-mark" aria-hidden="true">
        <Check size={24} />
      </span>
      <h2 className="bug-sent-title">{t("doneTitle")}</h2>
      <p className="bug-sent-text">{t.rich("doneText", { email, address: protectedAddress })}</p>
      <div className="bug-sent-actions">
        <Link href={pathOfScreen(back)} className="oml-btn">
          {t("backTo", { screen: t(`where.${back ?? "dashboard"}`) })}
        </Link>
        <button type="button" className="oml-btn2" onClick={again}>
          {t("another")}
        </button>
      </div>
    </section>
  );
}

function Form({ email, details, origin, lockout, again }: BugReportProps & { again: () => void }) {
  const t = useTranslations("app.reportBug");
  const canOpen = useCanOpen();
  const [r, send, sending] = useAnswer<BugResult | null, FormData>(sendOrFail, null);
  const [what, setWhat] = useState("");
  const [where, setWhere] = useState<BugScreen | "">(origin ?? "");
  const [frequency, setFrequency] = useState<BugFrequency>("always");
  const [technical, setTechnical] = useState(true);
  const { shot, error: shotError, choose, remove } = useScreenshot();

  if (r?.ok) return <Sent email={email} origin={origin} again={again} />;

  const failed = shotError ?? (r && !r.ok ? r.code : null);
  const error = failed ? t(`errors.${failed}`, { min: MIN_TEXT, max: MAX_BUG_REPORTS_PER_HOUR }) : null;

  return (
    <form
      className="bug-layout"
      aria-label={t("formLabel")}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (shot) data.set("screenshot", shot.file);
        startTransition(() => send(data));
      }}
      onPaste={(e) => {
        const image = firstImage(e.clipboardData.files);
        if (!image) return;
        e.preventDefault();
        choose(image);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        choose(firstImage(e.dataTransfer.files));
      }}
    >
      <div className="oml-card">
        <label className="oml-lb">
          {t("whatLabel")}
          <textarea className="oml-in" name="oQue" rows={5} required minLength={MIN_TEXT} maxLength={MAX_TEXT} placeholder={t("whatPlaceholder")} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
        <div className="bug-attach">
          <label className="oml-btn2 bug-attach-button">
            <ImagePlus size={16} aria-hidden="true" />
            {t(shot ? "screenshotChange" : "screenshotAdd")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                if (e.target.files?.length) choose(firstImage(e.target.files));
                e.target.value = "";
              }}
            />
          </label>
          {shot ? (
            <button type="button" className="oml-btn3" onClick={remove}>
              <X size={16} aria-hidden="true" />
              {t("screenshotRemove")}
            </button>
          ) : (
            <span className="oml-s bug-attach-hint">{t("screenshotHint")}</span>
          )}
        </div>
        <div className="cx-report-form-two">
          <label className="oml-lb">
            {t("whereLabel")}
            <select className="oml-in" name="onde" required value={where} onChange={(e) => setWhere(e.target.value as BugScreen)}>
              <option value="" disabled>
                {t("whereEmpty")}
              </option>
              {BUG_SCREENS.filter((id) => id === origin || canOpen(pathOfScreen(id))).map((id) => (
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
              <textarea className="oml-in" name="esperado" rows={2} maxLength={MAX_EXTRA} placeholder={t("expectedPlaceholder")} />
            </label>
            <label className="oml-lb">
              {t("stepsLabel")}
              <textarea className="oml-in" name="passos" rows={3} maxLength={MAX_EXTRA} placeholder={t("stepsPlaceholder")} />
            </label>
          </div>
        </details>
      </div>

      <section className="bug-send" aria-labelledby="bug-send-title">
        <h2 className="bug-send-title" id="bug-send-title">
          {t("previewTitle")}
        </h2>
        <BugTicket what={what} screen={where} frequency={frequency} screenshotUrl={shot?.url ?? null} technical={technical ? details : null} />
        <label className="cx-report-mark">
          <input type="checkbox" name="tecnico" checked={technical} onChange={(e) => setTechnical(e.target.checked)} />
          <span>{t("techLabel")}</span>
        </label>
        <div className="bug-send-foot">
          {lockout ? <p className="bug-send-problem">{t(`errors.${lockout}`)}</p> : null}
          {error ? (
            <p className="bug-send-problem" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="oml-btn" disabled={sending || lockout !== null}>
            {sending ? t("sending") : t("send")}
          </button>
          <p className="bug-send-reply">{t.rich("replyTo", { email, address: protectedAddress })}</p>
        </div>
      </section>
    </form>
  );
}

export function BugReport(props: BugReportProps) {
  const [run, setRun] = useState(0);
  return <Form key={run} {...props} again={() => setRun((n) => n + 1)} />;
}
