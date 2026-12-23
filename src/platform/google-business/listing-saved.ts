import "server-only";

import { rememberAppEdit } from "@/features/alerts/app-changes";
import type { ListingField } from "@/features/alerts/rules";
import { approveAppEdit } from "@/features/profile-protection/app-edits";

import { readFieldValues, type FieldValues, type ProtectedField } from "./location-fields";
import type { SavedListing } from "./listing-api";

const SAVED_FIELDS: Record<string, { field: ProtectedField; alert: ListingField }> = {
  "profile.description": { field: "description", alert: "description" },
  regularHours: { field: "hours", alert: "hours" },
};

export function savedFields(mask: readonly string[]): { approved: ProtectedField[]; alerts: ListingField[] } {
  const known = mask.map((m) => SAVED_FIELDS[m]).filter((x) => x !== undefined);
  return { approved: known.map((k) => k.field), alerts: known.map((k) => k.alert) };
}

export async function rememberListingSave(accountId: string, profileId: string, saved: SavedListing, now: Date): Promise<void> {
  const { approved, alerts } = savedFields(saved.mascara);
  if (!approved.length) return;
  const current = readFieldValues(saved.raw);
  const values: FieldValues = Object.fromEntries(approved.map((f) => [f, current[f] ?? null]));
  await approveAppEdit(accountId, profileId, values, now);
  await rememberAppEdit(accountId, profileId, saved.raw, alerts);
}
