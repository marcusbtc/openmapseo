"use client";


import { unlockReport } from "./unlock-action";
import { useAnswer } from "@/ui/state/use-work";

export type LockTexts = { title: string; lede: string; label: string; submit: string; checking: string; wrong: string; throttled: string };

export function ReportLock({ token, texts }: { token: string; texts: LockTexts }) {
  const [result, send, pending, keepTyped] = useAnswer(unlockReport, null);
  return (
    <form action={send} onReset={keepTyped} className="rp-lock">
      <h1 className="rp-lock-title">{texts.title}</h1>
      <p className="rp-lock-lede">{texts.lede}</p>
      <input type="hidden" name="token" value={token} />
      <label className="rp-lock-label">
        {texts.label}
        <input className="rp-lock-input" type="password" name="password" required maxLength={100} autoComplete="current-password" autoFocus aria-describedby={result ? "rp-lock-error" : undefined} aria-invalid={result ? true : undefined} />
      </label>
      {result ? (
        <p id="rp-lock-error" className="rp-lock-error" role="alert">
          {result.error === "throttled" ? texts.throttled : texts.wrong}
        </p>
      ) : null}
      <button type="submit" className="rp-lock-button" disabled={pending}>
        {pending ? texts.checking : texts.submit}
      </button>
    </form>
  );
}
