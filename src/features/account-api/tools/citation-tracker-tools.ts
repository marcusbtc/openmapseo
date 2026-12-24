import "server-only";

import { z } from "zod";

import { CUSTOM_NAME_MAX, LISTING_STATUSES, NOTES_MAX, URL_MAX } from "@/features/citation-tracker/model";
import { addCustomDirectory, recheckListing, removeCustomDirectory, RECHECKS_PER_HOUR, trackerCsv, trackerState, updateListing, type TrackerRow } from "@/features/citation-tracker/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { accountProfile, isoDate, profileId } from "@/features/account-api/shared";

const directoryId = z.string().min(1).max(64).describe("Directory id from get_citation_tracker, such as bing or custom:1a2b3c.");

const recheckOut = z
  .object({
    at: isoDate,
    result: z.enum(["consistent", "divergent", "incomplete", "not_found", "unreadable"]),
    nameMatches: z.boolean().nullable(),
    phone: z.enum(["match", "different", "missing"]).nullable(),
    address: z.enum(["match", "missing"]).nullable(),
  })
  .nullable()
  .describe("Last check of the listing page against the profile. null until checked.");

const rowOut = z.object({
  directory: z.string(),
  name: z.string(),
  addListingUrl: z.string().describe("Where the business adds or claims its listing."),
  custom: z.boolean(),
  status: z.enum(LISTING_STATUSES),
  listingUrl: z.string().nullable(),
  notes: z.string(),
  lastCheck: recheckOut,
  foundByCitationCheck: z.object({ state: z.enum(["consistent", "divergent", "incomplete"]), url: z.string() }).nullable().describe("What the last run_citations found in this directory."),
});

function rowView(r: TrackerRow) {
  return {
    directory: r.id,
    name: r.name,
    addListingUrl: r.signupUrl,
    custom: r.custom,
    status: r.status,
    listingUrl: r.listingUrl,
    notes: r.notes,
    lastCheck: r.recheck ? { at: r.recheck.at, result: r.recheck.result, nameMatches: r.recheck.name, phone: r.recheck.phone, address: r.recheck.address } : null,
    foundByCitationCheck: r.napCheck,
  };
}

const UPDATE_ERRORS: Record<string, AccountApiError> = {
  status: new AccountApiError(400, "invalid_params", `status must be one of ${LISTING_STATUSES.join(", ")}.`),
  url: new AccountApiError(400, "invalid_params", `listing_url must be an http or https address of up to ${URL_MAX} characters.`),
  notes: new AccountApiError(400, "invalid_params", `notes takes up to ${NOTES_MAX} characters.`),
  nothing: new AccountApiError(400, "invalid_params", "Send status, listing_url or notes."),
  no_profile: new AccountApiError(404, "no_profile", "No business profile is connected, or the profile id is not in this account."),
  unknown_directory: new AccountApiError(404, "not_found", "This directory is not in the tracker. get_citation_tracker lists them."),
  name: new AccountApiError(400, "invalid_params", `name needs 2 to ${CUSTOM_NAME_MAX} characters.`),
  too_many: new AccountApiError(409, "limit_reached", "This profile already has the most custom directories allowed. Remove one first."),
  no_url: new AccountApiError(409, "no_listing_url", "Save the listing_url of this directory first with update_citation_listing."),
  rate_limited: new AccountApiError(429, "rate_limited", `Limit of ${RECHECKS_PER_HOUR} listing checks per account an hour. Try again later.`),
};

const getCitationTracker = defineAction({
  name: "get_citation_tracker",
  description:
    "The citation building tracker of a profile: the details to copy into each directory (name, address, phone, website, categories, hours, description), each directory with its add-listing link, status (todo, submitted, live, needs_fix), listing link, notes and last check, and the progress. Open Map SEO does not submit listings: the owner adds them in each directory and marks them here.",
  scope: "read",
  method: "GET",
  path: "/citation-tracker",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    details: z.object({ name: z.string(), address: z.string().nullable(), phone: z.string().nullable(), website: z.string().nullable(), description: z.string().nullable(), categories: z.array(z.string()), hours: z.array(z.string()) }),
    progress: z.object({ total: z.number(), live: z.number(), submitted: z.number(), needsFix: z.number(), todo: z.number(), percent: z.number().describe("Share of directories marked live.") }),
    directories: z.array(rowOut),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const state = await trackerState(accountId, profile.id);
    if (!state) throw UPDATE_ERRORS.no_profile!;
    return { profile: state.profile, details: state.kit, progress: state.progress, directories: state.rows.map(rowView) };
  },
});

const updateCitationListing = defineAction({
  name: "update_citation_listing",
  description: "Set the status, the listing link or the notes of one directory in the citation building tracker. Free. Only changes the tracker, never the directory.",
  scope: "write",
  method: "POST",
  path: "/citation-tracker/listing",
  input: z.object({
    profile_id: profileId,
    directory: directoryId,
    status: z.enum(LISTING_STATUSES).optional(),
    listing_url: z.string().max(URL_MAX).nullable().optional().describe("Link to the listing once it exists. null or an empty string clears it."),
    notes: z.string().max(NOTES_MAX).optional(),
  }),
  output: rowOut,
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const done = await updateListing(accountId, profile.id, String(args.directory), { status: args.status, listingUrl: args.listing_url, notes: args.notes });
    if (!done.ok) throw UPDATE_ERRORS[done.code] ?? UPDATE_ERRORS.nothing!;
    return rowView(done.row);
  },
});

const addCitationDirectory = defineAction({
  name: "add_citation_directory",
  description: "Add a directory of your own to the citation building tracker, with the page where a business adds its listing. Adding the same name again returns the existing one.",
  scope: "write",
  method: "POST",
  path: "/citation-tracker/directories",
  input: z.object({ profile_id: profileId, name: z.string().min(2).max(CUSTOM_NAME_MAX), add_listing_url: z.string().max(URL_MAX).describe("http or https address.") }),
  output: z.object({ directory: z.string() }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const done = await addCustomDirectory(accountId, profile.id, { name: args.name, url: args.add_listing_url });
    if (!done.ok) throw UPDATE_ERRORS[done.code] ?? UPDATE_ERRORS.url!;
    return { directory: done.id };
  },
});

const removeCitationDirectory = defineAction({
  name: "remove_citation_directory",
  description: "Remove a directory you added to the citation building tracker, with its status and notes. The 22 built-in directories cannot be removed.",
  scope: "write",
  method: "POST",
  path: "/citation-tracker/directories/remove",
  destructive: true,
  input: z.object({ profile_id: profileId, directory: directoryId }),
  output: z.object({ removed: z.boolean() }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    return { removed: await removeCustomDirectory(accountId, profile.id, String(args.directory)) };
  },
});

const checkCitationListing = defineAction({
  name: "check_citation_listing",
  description: `Open the saved listing link of one directory and compare its name, address and phone with the profile, the same comparison run_citations makes. Free. ${RECHECKS_PER_HOUR} checks per account an hour. Some directories block automated reads; the result is then unreadable.`,
  scope: "write",
  method: "POST",
  path: "/citation-tracker/check",
  input: z.object({ profile_id: profileId, directory: directoryId }),
  output: recheckOut.unwrap(),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const done = await recheckListing(accountId, profile.id, String(args.directory));
    if (!done.ok) throw UPDATE_ERRORS[done.code] ?? UPDATE_ERRORS.no_url!;
    const r = done.recheck;
    return { at: r.at, result: r.result, nameMatches: r.name, phone: r.phone, address: r.address };
  },
});

const exportCitationTrackerCsv = defineAction({
  name: "export_citation_tracker_csv",
  description: "The citation building tracker as CSV, the same file the app downloads: directory, status, listing link, add-listing link, last check, checked on and notes.",
  scope: "read",
  method: "GET",
  path: "/citation-tracker/csv",
  format: "csv",
  input: z.object({ profile_id: profileId }),
  output: z.object({ filename: z.string(), csv: z.string().describe("The CSV text. REST answers it as text/csv; MCP returns it as the tool text.") }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const state = await trackerState(accountId, profile.id, { google: async () => null });
    if (!state) throw UPDATE_ERRORS.no_profile!;
    const status = { todo: "To do", submitted: "Submitted", live: "Live", needs_fix: "Needs fix" } as const;
    const checks = { consistent: "Consistent", divergent: "Mismatch", incomplete: "Incomplete", not_found: "Business not found on the page", unreadable: "Page could not be read" } as const;
    const csv = trackerCsv(state, { header: ["Directory", "Status", "Listing", "Add listing", "Last check", "Checked on", "Notes"], status: (s) => status[s], recheck: (r) => checks[r] });
    return { filename: `citations-${new Date().toISOString().slice(0, 10)}.csv`, csv };
  },
});

export const CITATION_TRACKER_ACTIONS: AccountAction[] = [getCitationTracker, updateCitationListing, addCitationDirectory, removeCitationDirectory, checkCitationListing, exportCitationTrackerCsv];
