import type { ReportLanguage } from "../monthly/report-period";
import type { Change, ReportPart } from "../shared-report/report-story";

export type SentState = "opened" | "sent" | "ready" | "empty" | "missing";
export type ReportState = SentState | "failed";

type Delivery = { sentAt: Date | null; opens: number; sendError: string | null };

export function reportState(report: Delivery | null, hasNumbers = true): ReportState {
  if (!report) return "missing";
  if (report.sendError) return "failed";
  if (report.opens > 0) return "opened";
  if (report.sentAt) return "sent";
  return hasNumbers ? "ready" : "empty";
}

type MonthLink = { id: string; label: string; page: string; pdf: string };
type RowReport = { id: string; page: string; share: string; pdf: string; locked: boolean; error: string | null };
type RowSchedule = { emails: string; day: number; active: boolean; next: string | null };
export type RowNumber = { value: string; change: Change | null };
export type ReportRow = {
  id: string;
  name: string;
  city: string | null;
  language: ReportLanguage;
  state: ReportState;
  stateNote: string;
  report: RowReport | null;
  schedule: RowSchedule | null;
  hideNext: boolean;
  contacts: RowNumber | null;
  place: RowNumber | null;
  missing: ReportPart[];
  months: MonthLink[];
};

export const STATE_ORDER: readonly SentState[] = ["opened", "sent", "ready", "empty", "missing"];
const ATTENTION: Record<ReportState, number> = { failed: 0, missing: 1, empty: 2, ready: 3, sent: 4, opened: 5 };

export const byAttention = (rows: readonly ReportRow[]): ReportRow[] => [...rows].sort((a, b) => ATTENTION[a.state] - ATTENTION[b.state]);

export function countStates(rows: readonly Pick<ReportRow, "state">[]): Record<SentState, number> {
  const counts: Record<SentState, number> = { opened: 0, sent: 0, ready: 0, empty: 0, missing: 0 };
  for (const { state } of rows) counts[state === "failed" ? "ready" : state] += 1;
  return counts;
}

export type NextAction = { kind: "build"; count: number } | { kind: "check"; client: string; page: string } | { kind: "empty"; client: string; page: string } | { kind: "wait"; count: number; page: string } | { kind: "done"; page: string };

export function nextAction(rows: readonly ReportRow[]): NextAction | null {
  const missing = rows.filter((row) => row.state === "missing").length;
  if (missing) return { kind: "build", count: missing };
  const waiting = rows.find((row) => row.state === "failed" || row.state === "ready");
  if (waiting?.report) return { kind: "check", client: waiting.name, page: waiting.report.page };
  const empty = rows.find((row) => row.state === "empty");
  if (empty) return { kind: "empty", client: empty.name, page: `/app/grid?business=${encodeURIComponent(empty.id)}` };
  const unopened = rows.filter((row) => row.state === "sent");
  const page = (unopened[0] ?? rows[0])?.report?.page;
  if (!page) return null;
  return unopened.length ? { kind: "wait", count: unopened.length, page } : { kind: "done", page };
}
