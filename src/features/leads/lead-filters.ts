import type { LeadBusiness } from "./types";

export type LeadFilter = "all" | "unclaimed" | "noSite" | "topRated";

export const FILTERS: ReadonlyArray<{ id: LeadFilter; key: "filterAll" | "filterUnclaimed" | "filterNoSite" | "filterTopRated" }> = [
  { id: "all", key: "filterAll" },
  { id: "unclaimed", key: "filterUnclaimed" },
  { id: "noSite", key: "filterNoSite" },
  { id: "topRated", key: "filterTopRated" },
];

export function matchesFilter(item: LeadBusiness, active: LeadFilter): boolean {
  if (active === "unclaimed") return item.claimed === false;
  if (active === "noSite") return !item.site;
  if (active === "topRated") return item.rating !== null && item.rating >= 4.5;
  return true;
}
