"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import type { SettingsResult } from "@/features/settings/actions";

function Button({ label, busy, variant }: { label: string; busy: string; variant: "secondary" | "text" }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`${variant === "text" ? "oml-btn3" : "oml-btn2"} oml-sm`} disabled={pending} aria-busy={pending}>
      {pending ? busy : label}
    </button>
  );
}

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
  const [r, send] = useActionState(action, null);
  return (
    <form action={send} className="al-button">
      <Button label={label} busy={busy} variant={variant} />
      {r ? (
        <p role={r.ok ? "status" : "alert"} className={`oml-s al-result ${r.ok ? "oml-ok" : "oml-bad"}`} data-tone={r.ok ? "ok" : "bad"}>
          {r.message}
        </p>
      ) : null}
    </form>
  );
}
