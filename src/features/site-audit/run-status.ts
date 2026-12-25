import type { RunState } from "./actions";

export type RunStatus = { kind: "ready" | "running" | "failed"; line: string } | { kind: "blocked"; line: null };

export function runStatus(state: RunState | null, pending: boolean): RunStatus {
  if (pending) return { kind: "running", line: "siteAudit.runWait" };
  if (state?.erro === "site_bloqueado") return { kind: "blocked", line: null };
  if (state?.erro) return { kind: "failed", line: `siteAudit.errors.${state.erro}` };
  if (state?.unreadPages) return { kind: "failed", line: `siteCrawl.errors.${state.unreadPages}` };
  return { kind: "ready", line: "siteAudit.runFree" };
}
