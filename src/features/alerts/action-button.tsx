"use client";


import type { SettingsResult } from "@/features/settings/actions";
import { PendingButton } from "@/ui/state/action-form";
import { useAnswer } from "@/ui/state/use-work";

export function ActionButton({
  action,
  label,
  busy,
  variant = "secondary",
}: {
  action: (p: SettingsResult, f: FormData) => Promise<SettingsResult>;
  label: string;
  busy: string;
  variant?: "secondary" | "text";
}) {
  const [r, send] = useAnswer(action, null);
  return (
    <form action={send} className="al-button">
      <PendingButton className={`${variant === "text" ? "oml-btn3" : "oml-btn2"} oml-sm`} pendingLabel={busy}>
        {label}
      </PendingButton>
      {r ? (
        <p role={r.ok ? "status" : "alert"} className={`oml-s al-result ${r.ok ? "oml-ok" : "oml-bad"}`} data-tone={r.ok ? "ok" : "bad"}>
          {r.message}
        </p>
      ) : null}
    </form>
  );
}
