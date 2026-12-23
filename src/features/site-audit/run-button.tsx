"use client";

import { useActionState } from "react";

import { runAuditAction, type RunState } from "@/features/site-audit/actions";

export type BlockedCopy = { title: string; text: string; fix: string };

export function RunAuditButton({ profileId, rotulo, rodando, errors, blocked }: { profileId: string; rotulo: string; rodando: string; errors: Record<NonNullable<RunState["erro"]>, string>; blocked: BlockedCopy }) {
  const [state, action, pending] = useActionState(runAuditAction, null);
  const showBlocked = !pending && state?.erro === "site_bloqueado";
  return (
    <form action={action} className="oml-col">
      <input type="hidden" name="profileId" value={profileId} />
      <div className="oml-row cx-audit-run">
        <button type="submit" className="oml-btn oml-sm" disabled={pending} aria-busy={pending}>
          {pending ? rodando : rotulo}
        </button>
        <p className="oml-s" role="status" aria-live="polite">
          {showBlocked ? "" : !pending && state?.erro ? errors[state.erro] : pending ? rodando : ""}
        </p>
      </div>
      {showBlocked ? (
        <div className="oml-notice cx-audit-blocked" data-tone="warn" role="alert" data-audit="blocked">
          <strong>{blocked.title}</strong>
          <p>{blocked.text}</p>
          <p>{blocked.fix}</p>
        </div>
      ) : null}
    </form>
  );
}
