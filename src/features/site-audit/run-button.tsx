"use client";

import { useTranslations } from "next-intl";

import { runAuditAction } from "@/features/site-audit/actions";
import { useAnswer } from "@/ui/state/use-work";

import { runStatus } from "./run-status";

export function RunAuditButton({ profileId, first }: { profileId: string; first: boolean }) {
  const t = useTranslations("app");
  const [state, action, pending] = useAnswer(runAuditAction, null);
  const status = runStatus(state, pending);
  return (
    <form action={action} className="oml-col site-run">
      <input type="hidden" name="profileId" value={profileId} />
      <div className="oml-row site-run-line">
        <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending}>
          {t(`siteAudit.${pending ? "running" : first ? "run" : "rerun"}`)}
        </button>
        <p className="site-run-status" role="status" aria-live="polite" data-tone={status.kind === "failed" ? "bad" : undefined}>
          {status.line && t(status.line)}
        </p>
      </div>
      {status.kind === "blocked" ? (
        <div className="oml-notice site-blocked" data-tone="warn" role="alert" data-audit="blocked">
          <strong>{t("siteAudit.blocked.title")}</strong>
          <p>{t("siteAudit.blocked.text")}</p>
          <p>{t("siteAudit.blocked.fix", { agent: "OpenMapSEO-Audit" })}</p>
        </div>
      ) : null}
    </form>
  );
}
