"use client";

import { useTranslations } from "next-intl";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import type { SettingsResult } from "@/features/settings/actions";

export function Expandable({ title, summary, summaryNode, action, children }: { title: string; summary: string; summaryNode?: ReactNode; action?: string; children: ReactNode }) {
  const t = useTranslations("app.telas.settings");
  return (
    <details className="st-expand">
      <summary>
        <span>{title}</span>
        <span className="st-expand-summary oml-s" title={summary}>
          {summaryNode ?? summary}
        </span>
        <span className="st-expand-action oml-btn2 oml-sm">{action ?? t("edit")}</span>
      </summary>
      <div className="st-expand-body">{children}</div>
    </details>
  );
}

function SubmitButton({ secondary, children }: { secondary?: boolean; children: ReactNode }) {
  const { pending } = useFormStatus();
  const t = useTranslations("app.telas.settings");
  return (
    <button type="submit" className={secondary ? "oml-btn2" : "oml-btn"} disabled={pending}>
      {pending ? t("saving") : children}
    </button>
  );
}

type SettingsAction = (previous: SettingsResult, form: FormData) => Promise<SettingsResult>;

export function SettingsForm({ action, button, resetOnSuccess, secondary, children }: { action: SettingsAction; button: string; resetOnSuccess?: boolean; secondary?: boolean; children: ReactNode }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, submit] = useActionState(async (previous: SettingsResult, form: FormData) => {
    const next = await action(previous, form);
    if (next?.ok && resetOnSuccess) formRef.current?.reset();
    return next;
  }, null);
  return (
    <form ref={formRef} action={submit} className="st-form">
      {children}
      <div className="st-form-actions">
        <SubmitButton secondary={secondary}>{button}</SubmitButton>
        {result ? (
          <p role={result.ok ? "status" : "alert"} className={`oml-s ${result.ok ? "oml-ok" : "oml-bad"}`}>
            {result.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function SettingsField({ label, hint, className, ...props }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="oml-lb">
      {label}
      <input className={className ?? "oml-in"} {...props} />
      {hint ? <span className="oml-hint">{hint}</span> : null}
    </label>
  );
}

export function RemoveButton({ action, name, confirm }: { action: () => Promise<void>; name: string; confirm?: string }) {
  const [confirming, setConfirming] = useState(false);
  const t = useTranslations("app.telas.settings");
  if (!confirming) {
    return (
      <button type="button" className="oml-btn3 oml-sm st-danger" onClick={() => setConfirming(true)}>
        {t("remove")}
      </button>
    );
  }
  return (
    <form action={action} className="oml-row">
      <button type="submit" className="oml-btn oml-danger oml-sm">
        {confirm ?? t("removeName", { name })}
      </button>
      <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirming(false)}>
        {t("cancel")}
      </button>
    </form>
  );
}
