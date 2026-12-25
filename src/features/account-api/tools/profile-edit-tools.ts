import "server-only";

import { z } from "zod";

import { DESCRIPTION_MAX, NOTES_MAX, descriptionLanguageOf } from "@/features/description-writer/model";
import { writeDescriptionOptions } from "@/features/description-writer/service";
import { AI_DRAFT_ITEM } from "@/features/posts/writing/ai-drafts";
import {
  ADDITIONAL_CATEGORIES_MAX,
  ADDRESS_LINES_MAX,
  ADDRESS_PART_MAX,
  changedAttributeLines,
  editLines,
  POSTAL_CODE_MAX,
  TITLE_MAX,
  type EditableField,
  type EditProblem,
  type FieldDiff,
  type InputError,
} from "@/features/profile-edit/model";
import { applyProfileEdit, listProfileEdits, previewProfileEdit, readAttributeOptions, readEditableFields, searchEditCategories } from "@/features/profile-edit/service";
import { refusalKind, type AttributeType, type RefusalKind } from "@/platform/google-business/location-fields";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter, keyOwner } from "@/features/account-api/owner";
import { priceOf, PRICE_NOTE } from "@/features/account-api/price-text";
import { scopesOf } from "@/platform/auth/agents/account-scopes";
import { accountProfile, fail, flag, idempotencyKey, isOn, isoDate, keyOf, profileId } from "@/features/account-api/shared";

const REFUSAL_TEXT: Record<RefusalKind, string> = {
  country: "The country of the address cannot change.",
  pin: "Google needs the map pin placed for this address: set it in Google Business Profile.",
  storefront: "This category needs a visible address, so it cannot be hidden or removed.",
  serviceArea: "Google refused these service areas for this business.",
  attribute: "Google refused an attribute value; list_profile_attributes has the accepted ones.",
  address: "Check the street, city, state and postal code.",
};

const API_FIELDS = ["name", "phone", "website", "categories", "description", "address", "service_areas", "attributes"] as const;
type ApiField = (typeof API_FIELDS)[number];

const API_NAME: Record<EditableField, ApiField> = {
  title: "name",
  phone: "phone",
  website: "website",
  categories: "categories",
  description: "description",
  address: "address",
  serviceArea: "service_areas",
  attributes: "attributes",
};

const INPUT_MESSAGES: Record<InputError | EditProblem | "nothing_changed" | "attributes_unreadable", AccountApiError> = {
  nothing: new AccountApiError(400, "invalid_params", "Send at least one of name, phone, website, primary_category, additional_categories, description, address, hide_address, keep_service_areas, attributes."),
  title_empty: new AccountApiError(400, "invalid_params", "name cannot be empty."),
  title_long: new AccountApiError(400, "invalid_params", `name is longer than ${TITLE_MAX} characters.`),
  phone_invalid: new AccountApiError(400, "invalid_params", "phone needs 6 to 20 digits, with only +, spaces, dots, dashes and brackets around them."),
  website_invalid: new AccountApiError(400, "invalid_params", "website is not an http or https address."),
  category_invalid: new AccountApiError(400, "invalid_params", "A category is not a Google category id such as categories/gcid:bakery. search_google_categories has the ids."),
  categories_many: new AccountApiError(400, "invalid_params", `additional_categories takes at most ${ADDITIONAL_CATEGORIES_MAX} categories.`),
  category_repeated: new AccountApiError(400, "invalid_params", "The same category is listed twice."),
  description_empty: new AccountApiError(400, "invalid_params", "description cannot be empty."),
  description_long: new AccountApiError(400, "invalid_params", `description is longer than ${DESCRIPTION_MAX} characters.`),
  description_rules: new AccountApiError(400, "description_rules", "Google refuses descriptions with links, phone numbers, prices, discounts, promotions or words in capital letters. Remove them and send it again."),
  address_empty: new AccountApiError(400, "address_empty", "address.lines needs at least one street line. Showing a hidden address again also needs the address."),
  address_long: new AccountApiError(400, "invalid_params", `address takes up to ${ADDRESS_LINES_MAX} lines of up to ${ADDRESS_PART_MAX} characters, and postal_code up to ${POSTAL_CODE_MAX}.`),
  address_invalid: new AccountApiError(400, "invalid_params", "address.lines, hide_address or keep_service_areas has the wrong type."),
  attribute_invalid: new AccountApiError(400, "invalid_params", "attributes maps attribute ids from list_profile_attributes to true or false, a choice, a list of choices, a link, or null to clear it."),
  area_needed: new AccountApiError(400, "area_needed", "A business with a hidden address needs at least one service area. Keep one area, or show the address."),
  area_unknown: new AccountApiError(400, "area_unknown", "keep_service_areas lists an area the profile does not have. The API can only keep or remove areas; add new ones on Google."),
  attribute_unknown: new AccountApiError(400, "attribute_unknown", "Google does not offer one of these attributes for this business's category. list_profile_attributes has the ones it offers."),
  attribute_value: new AccountApiError(400, "attribute_value", "An attribute value has the wrong kind: send true or false for a yes/no attribute, one of its choices, or a list of its choices. list_profile_attributes has them."),
  attribute_url: new AccountApiError(400, "attribute_url", "A link attribute needs an http or https address."),
  attributes_unreadable: new AccountApiError(409, "attributes_unreadable", "Google did not return the attributes of this profile, so they cannot be changed from here."),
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
  if (code === "recusado") {
    const kind = refusalKind(detail);
    const clear = kind ? ` ${REFUSAL_TEXT[kind]}` : "";
    throw new AccountApiError(422, "google_refused", `${detail ? `Google refused the change: ${detail}` : "Google refused the change."}${clear}${saved}`);
  }
  const error = GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.indisponivel!;
  throw saved ? new AccountApiError(error.status, error.code, `${error.message}${saved}`) : error;
}

async function writerProfile(context: AccountContext, args: Record<string, unknown>) {
  const profile = await accountProfile(context.accountId, args.profile_id);
  await requireKeyWriter(context, profile.id);
  return profile;
}

const categoryInput = z.string().min(1).max(160).describe("Google category id, such as categories/gcid:bakery or gcid:bakery. search_google_categories has the ids.");

function addressInput(v: unknown): Record<string, unknown> | undefined {
  if (!v || typeof v !== "object") return undefined;
  const a = v as Record<string, unknown>;
  return { addressLines: a.lines, sublocality: a.district, locality: a.city, administrativeArea: a.state, postalCode: a.postal_code };
}

function editInput(args: Record<string, unknown>): Record<string, unknown> {
  const address = addressInput(args.address);
  return {
    ...(address ? { address } : {}),
    ...(typeof args.hide_address === "boolean" ? { hideAddress: args.hide_address } : {}),
    ...(Array.isArray(args.keep_service_areas) ? { keepServiceAreas: args.keep_service_areas } : {}),
    ...(args.attributes && typeof args.attributes === "object" ? { attributes: args.attributes } : {}),
    ...(typeof args.name === "string" ? { title: args.name } : {}),
    ...(typeof args.phone === "string" ? { phone: args.phone } : {}),
    ...(typeof args.website === "string" ? { website: args.website } : {}),
    ...(typeof args.primary_category === "string" ? { primaryCategory: { name: args.primary_category } } : {}),
    ...(Array.isArray(args.additional_categories) ? { additionalCategories: args.additional_categories.map((name) => ({ name })) } : {}),
    ...(typeof args.description === "string" ? { description: args.description } : {}),
  };
}

const YES_NO = { yes: "yes", no: "no" };

function changeView(d: FieldDiff, labels: ReadonlyMap<string, string> = new Map()) {
  if (d.field === "attributes") return { field: API_NAME[d.field], ...changedAttributeLines(d.before, d.after, labels, YES_NO) };
  return { field: API_NAME[d.field], before: editLines(d.field, d.before), after: editLines(d.field, d.after) };
}

const changeOutput = z.object({
  field: z.enum(API_FIELDS),
  before: z.array(z.string()).describe("The value on Google now, as text lines. Categories list the primary one first."),
  after: z.array(z.string()).describe("The value after the change, as text lines."),
});

const updateProfileFields = defineAction({
  name: "update_profile_fields",
  description:
    "Change the name, primary phone, website, categories, description, address, service areas or attributes of a Google Business Profile that the account's Google connection manages. Free. Start with dry_run true to see each change next to the value on Google now; then send the same fields with confirm true to write them. A name or address change can make Google ask the owner to verify the business again. When profile protection is on, the new values become the approved version, so protection keeps them. Every write is logged in list_profile_edits.",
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
    description: z.string().min(1).max(DESCRIPTION_MAX + 50).optional().describe(`Business description, up to ${DESCRIPTION_MAX} characters, with no links, phone numbers, prices or promotions. write_business_description writes options with AI.`),
    address: z
      .object({
        lines: z.array(z.string().max(ADDRESS_PART_MAX)).min(1).max(ADDRESS_LINES_MAX).describe("Street lines, such as street and number, then unit."),
        district: z.string().max(ADDRESS_PART_MAX).optional(),
        city: z.string().max(ADDRESS_PART_MAX).optional(),
        state: z.string().max(ADDRESS_PART_MAX).optional(),
        postal_code: z.string().max(POSTAL_CODE_MAX).optional(),
      })
      .strict()
      .optional()
      .describe("The storefront address. The country stays the one on Google. Google may ask the owner to verify the business again."),
    hide_address: z.boolean().optional().describe("true hides the address from customers and keeps only the service areas (the profile needs at least one). false shows it again; send address too when it was hidden."),
    keep_service_areas: z.array(z.string().max(200)).max(20).optional().describe("Service areas to keep, by name or place id, from get_profile_address. Areas left out are removed. New areas are added on Google."),
    attributes: z
      .record(z.string().max(160), z.union([z.boolean(), z.string().max(2000), z.array(z.string().max(200)).max(50), z.null()]))
      .optional()
      .describe("Attribute id from list_profile_attributes mapped to its new value: true or false, one choice, a list of choices, a link, or null to clear it. Attributes left out stay as they are."),
    dry_run: flag.describe("true to only compare with Google; nothing is written."),
    confirm: flag.describe("Must be true to write. The change goes public on Google."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    dryRun: z.boolean(),
    changes: z.array(changeOutput).describe("Only the fields whose value changes."),
    reverificationRisk: z.boolean().describe("true when the name or the address changes: Google may ask the owner to verify the business again."),
    written: z.array(z.enum(API_FIELDS)).describe("Fields written to Google. Empty on a dry run."),
    protectionUpdated: z.boolean().describe("true when profile protection now approves the new values."),
  }),
  async run(context, args) {
    const profile = await writerProfile(context, args);
    const input = editInput(args);
    if (isOn(args.dry_run)) {
      const preview = await previewProfileEdit(context.accountId, profile.id, input);
      if (!preview.ok) return failure(preview.code, "detail" in preview ? preview.detail : null);
      return { profile: { id: profile.id, name: profile.name }, dryRun: true, changes: preview.diffs.map((d) => changeView(d, preview.labels)), reverificationRisk: preview.reverification, written: [], protectionUpdated: false };
    }
    if (!isOn(args.confirm)) throw new AccountApiError(400, "confirm_required", "Send confirm true to write to Google, or dry_run true to only compare.");
    const owner = await keyOwner(context);
    const done = await applyProfileEdit(context.accountId, profile.id, input, { label: owner?.name || owner?.email || context.key.name, via: "api" });
    if (!done.ok) return failure(done.code, "detail" in done ? done.detail : null, done.written);
    return { profile: { id: profile.id, name: profile.name }, dryRun: false, changes: done.diffs.map((d) => changeView(d, done.labels)), reverificationRisk: done.reverification, written: done.written.map((f) => API_NAME[f]), protectionUpdated: done.protectionUpdated };
  },
});

const listProfileEditsAction = defineAction({
  name: "list_profile_edits",
  description: "Edits of the name, phone, website, categories, description, address, service areas and attributes made from the app or with update_profile_fields: who made each one, when, and the value before and after. Newest first.",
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
      edits: edits.map((e) => ({ id: e.id, ...changeView({ field: e.field, before: e.before, after: e.after }), by: e.actor, via: e.via, at: e.at.toISOString() })),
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


const ATTRIBUTE_TYPE: Record<AttributeType, "boolean" | "choice" | "choices" | "url"> = { BOOL: "boolean", ENUM: "choice", REPEATED_ENUM: "choices", URL: "url" };

const getProfileAddress = defineAction({
  name: "get_profile_address",
  description: "The storefront address and service areas of a profile, read live from Google, as update_profile_fields takes them. Free.",
  scope: "read",
  method: "GET",
  path: "/profile/address",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    address: z
      .object({ lines: z.array(z.string()), district: z.string().nullable(), city: z.string().nullable(), state: z.string().nullable(), postal_code: z.string().nullable(), country: z.string().nullable() })
      .nullable()
      .describe("null when the profile has no address or hides it."),
    addressHidden: z.boolean().describe("true when customers see only the service areas."),
    serviceAreas: z.array(z.object({ name: z.string(), placeId: z.string().nullable() })),
    pendingOnGoogle: z.boolean().describe("true while Google still reviews an earlier address change."),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const read = await readEditableFields(accountId, profile.id);
    if (!read.ok) return failure(read.code, "detail" in read ? read.detail : null);
    const a = read.values.address as Record<string, unknown> | null;
    const text = (v: unknown) => (typeof v === "string" && v ? v : null);
    return {
      profile: { id: profile.id, name: profile.name },
      address: a ? { lines: Array.isArray(a.addressLines) ? a.addressLines.map(String) : [], district: text(a.sublocality), city: text(a.locality), state: text(a.administrativeArea), postal_code: text(a.postalCode), country: text(a.regionCode) } : null,
      addressHidden: !a && read.serviceArea?.businessType === "CUSTOMER_LOCATION_ONLY",
      serviceAreas: (read.serviceArea?.places ?? []).map((p) => ({ name: p.placeName, placeId: p.placeId })),
      pendingOnGoogle: read.pendingFields.includes("address"),
    };
  },
});

const listProfileAttributes = defineAction({
  name: "list_profile_attributes",
  description: "Attributes Google offers for a profile's category, such as Wi-Fi, wheelchair access or a menu link, in the profile's language, with the value set now. Free. Change them with update_profile_fields and attributes.",
  scope: "read",
  method: "GET",
  path: "/profile/attributes",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    language: z.string().describe("Language of the names, from the profile on Google."),
    attributes: z.array(
      z.object({
        id: z.string().describe("Pass it as a key of attributes in update_profile_fields."),
        name: z.string(),
        group: z.string(),
        type: z.enum(["boolean", "choice", "choices", "url"]),
        choices: z.array(z.object({ value: z.string(), name: z.string() })).describe("Values for choice and choices. Empty otherwise."),
        value: z.union([z.boolean(), z.string(), z.array(z.string()), z.null()]).describe("Value on Google now. null when it is not set."),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const found = await readAttributeOptions(accountId, profile.id);
    if (!found.ok) return failure(found.code, "detail" in found ? found.detail : null);
    return {
      profile: { id: profile.id, name: profile.name },
      language: found.language,
      attributes: found.options.map((o) => ({ id: o.name.replace(/^attributes\//, ""), name: o.label, group: o.group, type: ATTRIBUTE_TYPE[o.valueType], choices: o.choices.map((c) => ({ value: c.value, name: c.label })), value: o.current })),
    };
  },
});

const DESCRIPTION_ERRORS: Record<string, AccountApiError> = {
  off: new AccountApiError(503, "not_configured", "AI writing is not configured on this server. Nothing was charged."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to write again."),
  ai: new AccountApiError(502, "ai_failed", "The AI could not write the options. The credit was returned. Try again."),
  refused: new AccountApiError(422, "ai_refused", "The AI refused these notes. Describe the business and try again. The credit was returned."),
};

const writeBusinessDescription = defineAction({
  name: "write_business_description",
  description: `Write a profile's Google description. Without text, AI writes 3 options from name, categories, services, products and city in the profile's language, under Google's rules (${DESCRIPTION_MAX} characters, no links, phones, prices or promotions); costs ${priceOf(AI_DRAFT_ITEM)} (reviewDraft in get_credits), refunded on failure, nothing written. ${PRICE_NOTE} With text: dry_run true compares with Google, confirm true writes it, both free; the edit is logged and protection approves it.`,
  scope: "write",
  method: "POST",
  path: "/profile/description",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    profile_id: profileId,
    text: z.string().min(1).max(DESCRIPTION_MAX + 50).optional().describe("The description to compare or write. Omit it to get 3 AI options."),
    notes: z.string().max(NOTES_MAX).optional().describe("Facts for the AI to use, such as a wood oven or free parking. Only used without text."),
    language: z.enum(["auto", "en", "pt-BR", "es"]).default("auto").describe("Language of the options. auto follows the profile's country on Google."),
    dry_run: flag.describe("With text: true to only compare with Google; nothing is written."),
    confirm: flag.describe("With text: must be true to write. The description goes public on Google."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    options: z.array(z.string()).describe("AI options when text was not sent. Empty otherwise."),
    language: z.enum(["en", "pt-BR", "es"]).nullable().describe("Language of the options. null when text was sent."),
    creditsCharged: z.number(),
    changes: z.array(changeOutput).describe("The description now on Google next to the new one. Empty when no text was sent."),
    written: z.boolean().describe("true when the description was written to Google."),
    protectionUpdated: z.boolean().describe("true when profile protection now approves the new description."),
  }),
  async run(context, args) {
    const profile = await writerProfile(context, args);
    const base = { profile: { id: profile.id, name: profile.name } };
    if (typeof args.text !== "string") {
      if (!scopesOf(context.key).includes("run")) throw new AccountApiError(403, "missing_scope", "Writing options with AI spends credits: this key also needs the \"run\" scope.");
      let language = args.language;
      if (language !== "en" && language !== "pt-BR" && language !== "es") {
        const fields = await readEditableFields(context.accountId, profile.id);
        language = descriptionLanguageOf(fields.ok ? fields.regionCode : null, "en");
      }
      const written = await writeDescriptionOptions(context.accountId, profile.id, { notes: typeof args.notes === "string" ? args.notes : "", language: language as "en" | "pt-BR" | "es" }, keyOf(args));
      if (!written.ok) {
        if (written.error === "balance") return fail("saldo");
        if (written.error === "no_profile") return failure("no_profile");
        throw DESCRIPTION_ERRORS[written.error] ?? DESCRIPTION_ERRORS.ai!;
      }
      return { ...base, options: written.options, language: language as "en" | "pt-BR" | "es", creditsCharged: written.charged, changes: [], written: false, protectionUpdated: false };
    }
    const input = { description: args.text };
    if (isOn(args.dry_run)) {
      const preview = await previewProfileEdit(context.accountId, profile.id, input);
      if (!preview.ok) return failure(preview.code, "detail" in preview ? preview.detail : null);
      return { ...base, options: [], language: null, creditsCharged: 0, changes: preview.diffs.map((d) => changeView(d)), written: false, protectionUpdated: false };
    }
    if (!isOn(args.confirm)) throw new AccountApiError(400, "confirm_required", "Send confirm true to write the description to Google, dry_run true to only compare, or no text to get AI options.");
    const owner = await keyOwner(context);
    const done = await applyProfileEdit(context.accountId, profile.id, input, { label: owner?.name || owner?.email || context.key.name, via: "api" });
    if (!done.ok) return failure(done.code, "detail" in done ? done.detail : null, done.written);
    return { ...base, options: [], language: null, creditsCharged: 0, changes: done.diffs.map((d) => changeView(d)), written: done.written.length > 0, protectionUpdated: done.protectionUpdated };
  },
});

export const PROFILE_EDIT_ACTIONS: AccountAction[] = [updateProfileFields, writeBusinessDescription, listProfileEditsAction, searchGoogleCategories, listProfileAttributes, getProfileAddress];
