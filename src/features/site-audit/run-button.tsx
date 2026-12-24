"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { runAuditAction, type RunState } from "@/features/site-audit/actions";

export type BlockedCopy = { title: string; text: string; fix: string };

export type RunTexts = { run: string; running: string; wait: string; free: string };

export function RunAuditButton({ profileId, texts, errors, blocked }: { profileId: string; texts: RunTexts; errors: Record<NonNullable<RunState["erro"]>, string>; blocked: BlockedCopy }) {
  const t = useTranslations("app.siteCrawl.errors");
  const [state, action, pending] = useActionState(runAuditAction, null);
  const showBlocked = !pending && state?.erro === "site_bloqueado";
  const failed = !pending && !showBlocked && state?.erro ? errors[state.erro] : !pending && state?.unreadPages ? t(state.unreadPages) : null;
  return (
    <form action={action} className="oml-col site-run">
      <input type="hidden" name="profileId" value={profileId} />
      <div className="oml-row site-run-line">
        <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending}>
          {pending ? texts.running : texts.run}
        </button>
        <p className="site-run-status" role="status" aria-live="polite" data-tone={failed ? "bad" : undefined}>
          {failed ?? (pending ? texts.wait : showBlocked ? "" : texts.free)}
        </p>
      </div>
      {showBlocked ? (
        <div className="oml-notice site-blocked" data-tone="warn" role="alert" data-audit="blocked">
          <strong>{blocked.title}</strong>
          <p>{blocked.text}</p>
          <p>{blocked.fix}</p>
        </div>
      ) : null}
    </form>
  );
}
