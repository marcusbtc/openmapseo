"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";

import type { SettingsResult } from "@/features/settings/actions";
import { useAnswer } from "@/ui/state/use-work";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

type SettingsAction = (previous: SettingsResult, form: FormData) => Promise<SettingsResult>;

export function SettingsForm({ action, button, resetOnSuccess, secondary, children }: { action: SettingsAction; button: string; resetOnSuccess?: boolean; secondary?: boolean; children: ReactNode }) {
  const t = useTranslations("app.telas.settings");
  const formRef = useRef<HTMLFormElement>(null);
  const [result, submit, , keepTyped] = useAnswer(async (previous: SettingsResult, form: FormData) => {
    const next = await action(previous, form);
    if (next?.ok && resetOnSuccess) formRef.current?.reset();
    return next;
  }, null);
  return (
    <form ref={formRef} action={submit} onReset={keepTyped} className="st-form">
      {children}
      <div className="st-form-actions">
        <PendingButton className={secondary ? "oml-btn2" : "oml-btn"} pendingLabel={t("saving")}>
          {button}
        </PendingButton>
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

export function RemoveButton({ action, name, label, confirm }: { action: () => Promise<void>; name: string; label?: string; confirm?: string }) {
  const [confirming, setConfirming] = useState(false);
  const t = useTranslations("app.telas.settings");
  if (!confirming) {
    return (
      <button type="button" className="oml-btn3 oml-sm st-danger" onClick={() => setConfirming(true)}>
        {label ?? t("remove")}
      </button>
    );
  }
  return (
    <ActionForm action={action} className="oml-row">
      <PendingButton className="oml-btn oml-danger oml-sm">
        {confirm ?? t("removeName", { name })}
      </PendingButton>
      <button type="button" className="oml-btn3 oml-sm" onClick={() => setConfirming(false)}>
        {t("cancel")}
      </button>
    </ActionForm>
  );
}
