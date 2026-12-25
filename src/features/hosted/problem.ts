import type { HostedProblem, HostedState } from "@/platform/hosted/state";

const SHOWN_FOR_MS = 15 * 60_000;

export type ShownProblem = { kind: "ended" } | Pick<HostedProblem, "kind" | "credits">;

export function problemToShow({ link, services, problem }: Pick<HostedState, "link" | "services" | "problem">, now = Date.now()): ShownProblem | null {
  if (link === "off" || !services.length) return null;
  if (link === "ended") return { kind: "ended" };
  return problem && now - problem.at < SHOWN_FOR_MS ? { kind: problem.kind, credits: problem.credits } : null;
}
