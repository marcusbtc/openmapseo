import "server-only";

import { rememberAppEdit } from "@/features/alerts/app-changes";
import type { ListingField } from "@/features/alerts/rules";
import { approveAppEdit, closeAppEditChanges, undoAppEdit } from "@/features/profile-protection/app-edits";

import { maskFields, readFieldValues, type FieldValues, type ProtectedField } from "@/platform/google-business/location-fields";
import type { SavedListing, SentListing } from "@/platform/google-business/listing-api";

const ALERT_FIELDS: Partial<Record<ProtectedField, ListingField>> = { description: "description", hours: "hours" };

export function sentValues(sent: SentListing): FieldValues {
  const values = readFieldValues(sent.corpo);
  return Object.fromEntries(maskFields(sent.mascara.join(",")).map((f) => [f, values[f] ?? null]));
}

export function listingApproval(accountId: string, profileId: string, now: Date) {
  let wrote: FieldValues = {};
  let previous: FieldValues | null = null;
  return {
    async approve(sent: SentListing): Promise<void> {
      wrote = sentValues(sent);
      previous = await approveAppEdit(accountId, profileId, wrote, now);
    },
    async undo(): Promise<void> {
      if (previous) await undoAppEdit(accountId, profileId, wrote, previous);
    },
    async saved(result: SavedListing): Promise<void> {
      const fields = Object.keys(wrote) as ProtectedField[];
      if (previous) await closeAppEditChanges(accountId, profileId, fields, now);
      const alerts = fields.map((f) => ALERT_FIELDS[f]).filter((f): f is ListingField => f !== undefined);
      await rememberAppEdit(accountId, profileId, result.raw, alerts);
    },
  };
}
