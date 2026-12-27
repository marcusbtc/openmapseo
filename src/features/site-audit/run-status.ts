import type { RunState } from "./actions";

export type RunStatus = { kind: "ready" | "running" | "failed"; line: string } | { kind: "blocked"; line: null };

export function runStatus(state: RunState | null, pending: boolean): RunStatus {
  if (pending) return { kind: "running", line: "siteAudit.runWait" };
  if (state?.error === "site_bloqueado") return { kind: "blocked", line: null };
  if (state?.error) return { kind: "failed", line: `siteAudit.errors.${state.error}` };
  if (state?.unreadPages) return { kind: "failed", line: `siteCrawl.errors.${state.unreadPages}` };
  return { kind: "ready", line: "siteAudit.runFree" };
}
