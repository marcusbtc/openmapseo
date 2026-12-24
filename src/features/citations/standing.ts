import type { CheckOutcome, Citation, CitationState } from "./check";

export const LANES = ["match", "confirm", "different", "missing"] as const;
export type Lane = (typeof LANES)[number];

const LANE_OF: Record<CitationState, Lane> = { consistente: "match", incompleta: "confirm", divergente: "different" };

export type LaneItem = { id: string; name: string; url: string; title: string | null };

export function laneItems(result: Pick<CheckOutcome, "citations" | "missing">): Record<Lane, LaneItem[]> {
  const lanes: Record<Lane, LaneItem[]> = { match: [], confirm: [], different: [], missing: result.missing.map((m) => ({ id: m.directory, name: m.name, url: m.signupUrl, title: null })) };
  for (const c of result.citations) lanes[LANE_OF[c.state]].push({ id: c.directory, name: c.directoryName, url: c.url, title: c.title });
  return lanes;
}

const matching = (result: Pick<CheckOutcome, "citations">) => result.citations.filter((c) => c.state === "consistente").length;

export type Standing = { matching: number; total: number; change: number | null };

export function standingOf(latest: Pick<CheckOutcome, "citations" | "totalDirectories">, previous: Pick<CheckOutcome, "citations"> | null): Standing {
  const now = matching(latest);
  return { matching: now, total: latest.totalDirectories, change: previous ? now - matching(previous) : null };
}

export type FixReason = "otherPhone" | "otherPhoneShown" | "otherName" | "phoneAndAddressUnseen" | "phoneUnseen" | "addressUnseen";
export type Fix = { citation: Citation; lane: "different" | "confirm"; reasons: FixReason[] };

function reasonsOf(c: Citation, ours: { address: string | null; phone: string | null }): FixReason[] {
  if (c.state === "divergente") {
    const reasons: FixReason[] = [];
    if (c.phone === "diferente") reasons.push(c.otherPhone && ours.phone ? "otherPhoneShown" : "otherPhone");
    if (!c.name) reasons.push("otherName");
    return reasons;
  }
  const phoneUnseen = Boolean(ours.phone) && c.phone !== "confere";
  const addressUnseen = Boolean(ours.address) && c.address !== "confere";
  if (phoneUnseen && addressUnseen) return ["phoneAndAddressUnseen"];
  return [phoneUnseen ? "phoneUnseen" : "addressUnseen"];
}

export function fixesOf(result: Pick<CheckOutcome, "citations" | "nap">): Fix[] {
  const pending = result.citations.filter((c) => c.state !== "consistente");
  const fixes = pending.map((citation): Fix => ({ citation, lane: citation.state === "divergente" ? "different" : "confirm", reasons: reasonsOf(citation, result.nap) }));
  return [...fixes.filter((f) => f.lane === "different"), ...fixes.filter((f) => f.lane === "confirm")];
}
