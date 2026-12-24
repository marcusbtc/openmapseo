import type { VisualState } from "@/ui/state/state";

import { pointsBack, VIEW_CHECKS, type AuditView, type CheckId, type CheckResult, type CheckState } from "./analyze";

export const CHECK_STATE_ATTR: Record<CheckState, string> = { ok: "ok", parcial: "partial", falta: "missing", sem_dados: "unknown" };

const VISUAL_STATE: Record<CheckState, VisualState> = { ok: "ok", parcial: "parcial", falta: "falta", sem_dados: "desconhecido" };

export function visualState(check: CheckResult | undefined): VisualState {
  return check ? VISUAL_STATE[check.state] : "desconhecido";
}

export function stateAttr(check: CheckResult | undefined): string {
  return CHECK_STATE_ATTR[check?.state ?? "sem_dados"];
}

export type Fix = { check: CheckResult; points: number };

export function openFixes(checks: readonly CheckResult[], view: AuditView = "local"): Fix[] {
  const points = pointsBack(checks, view);
  const order = VIEW_CHECKS[view];
  return checks
    .filter((check) => points.has(check.id))
    .map((check) => ({ check, points: points.get(check.id)! }))
    .sort((a, b) => b.points - a.points || order.indexOf(a.check.id) - order.indexOf(b.check.id));
}

export function fixId(id: CheckId): string {
  return `site-fix-${id}`;
}

export function missingFields(check: CheckResult | undefined): string[] {
  const missing = check?.values?.missing;
  return typeof missing === "string" ? missing.split(",").filter(Boolean) : [];
}
