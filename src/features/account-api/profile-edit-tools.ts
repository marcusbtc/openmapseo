import "server-only";

import { z } from "zod";

import { ADDITIONAL_CATEGORIES_MAX, TITLE_MAX, type EditableField, type FieldDiff, type InputError } from "@/features/profile-edit/model";
import { applyProfileEdit, listProfileEdits, previewProfileEdit, readEditableFields, searchEditCategories } from "@/features/profile-edit/service";
import { displayLines } from "@/platform/google-business/location-fields";

import { defineAction, type AccountAction, type AccountContext } from "./action";
import { AccountApiError } from "./failures";
import { requireKeyWriter, keyOwner } from "./owner";
import { accountProfile, flag, idempotencyKey, isOn, isoDate, profileId } from "./shared";

const API_FIELDS = ["name", "phone", "website", "categories"] as const;
type ApiField = (typeof API_FIELDS)[number];

const API_NAME: Record<EditableField, ApiField> = { title: "name", phone: "phone", website: "website", categories: "categories" };

const INPUT_MESSAGES: Record<InputError | "nothing_changed", AccountApiError> = {
  nothing: new AccountApiError(400, "invalid_params", "Send at least one of name, phone, website, primary_category, additional_categories."),
  title_empty: new AccountApiError(400, "invalid_params", "name cannot be empty."),
  title_long: new AccountApiError(400, "invalid_params", `name is longer than ${TITLE_MAX} characters.`),
  phone_invalid: new AccountApiError(400, "invalid_params", "phone needs 6 to 20 digits, with only +, spaces, dots, dashes and brackets around them."),
  website_invalid: new AccountApiError(400, "invalid_params", "website is not an http or https address."),
  category_invalid: new AccountApiError(400, "invalid_params", "A category is not a Google category id such as categories/gcid:bakery. search_google_categories has the ids."),
  categories_many: new AccountApiError(400, "invalid_params", `additional_categories takes at most ${ADDITIONAL_CATEGORIES_MAX} categories.`),
  category_repeated: new AccountApiError(400, "invalid_params", "The same category is listed twice."),
  nothing_changed: new AccountApiError(409, "nothing_changed", "Google already has these values."),
};

const GOOGLE_ERRORS: Record<string, AccountApiError> = {
  no_profile: new AccountApiError(404, "no_profile", "profile_id is not a profile that this account's Google connection manages."),
  no_google: new AccountApiError(503, "google_not_connected", "Google Business Profile is not connected to this account. Connect it in the app under Connections."),
  token: new AccountApiError(409, "google_connection_dropped", "The Google connection stopped working. Renew it in the app under Connections."),
  permissao: new AccountApiError(403, "google_forbidden", "Google says this login may not edit this profile."),
  api_desligada: new AccountApiError(503, "google_api_off", "The Business Profile API is off for this Google project."),
  limite: new AccountApiError(429, "google_rate_limited", "Google's request limit was reached. Try again later."),
  nao_encontrado: new AccountApiError(404, "google_not_found", "Google did not find this profile."),
  indisponivel: new AccountApiError(502, "google_unavailable", "Google did not answer. Try again."),
};

function failure(code: string, detail: string | null = null, written: readonly EditableField[] = []): never {
  const known = INPUT_MESSAGES[code as InputError];
  if (known) throw known;
  const saved = written.length ? ` These fields were saved before it stopped: ${written.map((f) => API_NAME[f]).join(", ")}.` : "";
  if (code === "recusado") throw new AccountApiError(422, "google_refused", `${detail ? `Google refused the change: ${detail}` : "Google refused the change."}${saved}`);
  const error = GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.indisponivel!;
  throw saved ? new AccountApiError(error.status, error.code, `${error.message}${saved}`) : error;
}

async function writerProfile(context: AccountContext, args: Record<string, unknown>) {
  const profile = await accountProfile(context.accountId, args.profile_id);
  await requireKeyWriter(context, profile.id);
  return profile;
}

const categoryInput = z.string().min(1).max(160).describe("Google category id, such as categories/gcid:bakery or gcid:bakery. search_google_categories has the ids.");

function editInput(args: Record<string, unknown>): Record<string, unknown> {
  return {
    ...(typeof args.name === "string" ? { title: args.name } : {}),
    ...(typeof args.phone === "string" ? { phone: args.phone } : {}),
    ...(typeof args.website === "string" ? { website: args.website } : {}),
    ...(typeof args.primary_category === "string" ? { primaryCategory: { name: args.primary_category } } : {}),
    ...(Array.isArray(args.additional_categories) ? { additionalCategories: args.additional_categories.map((name) => ({ name })) } : {}),
  };
}

function changeView(d: FieldDiff) {
  return { field: API_NAME[d.field], before: displayLines(d.field, d.before), after: displayLines(d.field, d.after) };
}

const changeOutput = z.object({
  field: z.enum(API_FIELDS),
  before: z.array(z.string()).describe("The value on Google now, as text lines. Categories list the primary one first."),
  after: z.array(z.string()).describe("The value after the change, as text lines."),
});

const updateProfileFields = defineAction({
  name: "update_profile_fields",
  description:
    "Change the name, primary phone, website or categories of a Google Business Profile that the account's Google connection manages. Free. Start with dry_run true to see each change next to the value on Google now; then send the same fields with confirm true to write them. A name change can make Google ask the owner to verify the business again. When profile protection is on, the new values become the approved version, so protection keeps them. Every write is logged in list_profile_edits.",
  scope: "write",
  method: "POST",
  path: "/profile/fields",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    profile_id: profileId,
    name: z.string().min(1).max(TITLE_MAX).optional().describe("Business name exactly as it appears on the storefront."),
    phone: z.string().max(40).optional().describe("Primary phone. An empty string removes it. Additional phones stay as they are."),
    website: z.string().max(2000).optional().describe("Website address. https:// is added when missing. An empty string removes it."),
    primary_category: categoryInput.optional(),
    additional_categories: z.array(categoryInput).max(ADDITIONAL_CATEGORIES_MAX).optional().describe(`The full list of additional categories, up to ${ADDITIONAL_CATEGORIES_MAX}. Send an empty list to remove them.`),
    dry_run: flag.describe("true to only compare with Google; nothing is written."),
    confirm: flag.describe("Must be true to write. The change goes public on Google."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    dryRun: z.boolean(),
    changes: z.array(changeOutput).describe("Only the fields whose value changes."),
    reverificationRisk: z.boolean().describe("true when the name changes: Google may ask the owner to verify the business again."),
    written: z.array(z.enum(API_FIELDS)).describe("Fields written to Google. Empty on a dry run."),
    protectionUpdated: z.boolean().describe("true when profile protection now approves the new values."),
  }),
  async run(context, args) {
    const profile = await writerProfile(context, args);
    const input = editInput(args);
    if (isOn(args.dry_run)) {
      const preview = await previewProfileEdit(context.accountId, profile.id, input);
      if (!preview.ok) return failure(preview.code, "detail" in preview ? preview.detail : null);
      return { profile: { id: profile.id, name: profile.name }, dryRun: true, changes: preview.diffs.map(changeView), reverificationRisk: preview.reverification, written: [], protectionUpdated: false };
    }
    if (!isOn(args.confirm)) throw new AccountApiError(400, "confirm_required", "Send confirm true to write to Google, or dry_run true to only compare.");
    const owner = await keyOwner(context);
    const done = await applyProfileEdit(context.accountId, profile.id, input, { label: owner?.name || owner?.email || context.key.name, via: "api" });
    if (!done.ok) return failure(done.code, "detail" in done ? done.detail : null, done.written);
    return { profile: { id: profile.id, name: profile.name }, dryRun: false, changes: done.diffs.map(changeView), reverificationRisk: done.reverification, written: done.written.map((f) => API_NAME[f]), protectionUpdated: done.protectionUpdated };
  },
});

const listProfileEditsAction = defineAction({
  name: "list_profile_edits",
  description: "Edits of the name, phone, website and categories made from the app or with update_profile_fields: who made each one, when, and the value before and after. Newest first.",
  scope: "read",
  method: "GET",
  path: "/profile/edits",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    edits: z.array(z.object({ id: z.string(), field: z.enum(API_FIELDS), before: z.array(z.string()), after: z.array(z.string()), by: z.string().describe("Name of the person, or of the API key's owner."), via: z.enum(["app", "api"]), at: isoDate })),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const edits = await listProfileEdits(accountId, profile.id, 50);
    return {
      profile: { id: profile.id, name: profile.name },
      edits: edits.map((e) => ({ id: e.id, field: API_NAME[e.field], before: displayLines(e.field, e.before), after: displayLines(e.field, e.after), by: e.actor, via: e.via, at: e.at.toISOString() })),
    };
  },
});

const searchGoogleCategories = defineAction({
  name: "search_google_categories",
  description: "Find Google category ids by name for update_profile_fields, in the profile's country. Free.",
  scope: "read",
  method: "GET",
  path: "/profile/categories",
  input: z.object({
    profile_id: profileId,
    query: z.string().min(2).max(80).describe("Part of the category name, such as bakery."),
    language: z.enum(["en", "pt-BR", "es"]).default("en").describe("Language of the category names."),
  }),
  output: z.object({ categories: z.array(z.object({ id: z.string().describe("Pass it as primary_category or in additional_categories."), name: z.string() })) }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const fields = await readEditableFields(accountId, profile.id);
    if (!fields.ok) return failure(fields.code, "detail" in fields ? fields.detail : null);
    const found = await searchEditCategories(accountId, profile.id, String(args.query), fields.regionCode ?? "US", String(args.language));
    if (!found.ok) return failure(found.code, "detail" in found ? found.detail : null);
    return { categories: found.categories.map((c) => ({ id: c.name, name: c.displayName })) };
  },
});

export const PROFILE_EDIT_ACTIONS: AccountAction[] = [updateProfileFields, listProfileEditsAction, searchGoogleCategories];
