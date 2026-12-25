import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { listingConnection, prepareListing, prepareServicesSubmit, readServicesFromGoogle, saveListing } from "@/features/profile/google-listing";
import { DAYS, type Edit, type GoogleListing, type GoogleService } from "@/platform/google-business/listing";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { requireKeyWriter } from "@/features/account-api/owner";
import { fail, idempotencyKey, language, linkedBusiness, listingProfileId, type LinkedBusiness } from "@/features/account-api/shared";

const EDIT_ERRORS = ["descricao_longa", "horario_invalido", "horario_sobreposto", "intervalos_demais", "servico_vazio", "servico_longo", "servico_descricao_longa", "servico_repetido", "servicos_demais"];

const hourPeriod = z.object({
  day: z.enum(DAYS),
  opens: z.string().regex(/^\d{2}:\d{2}$/).describe("HH:MM."),
  closes: z.string().regex(/^\d{2}:\d{2}$/).describe("HH:MM. 24:00 for midnight; a time before opens ends the next day."),
});
const service = z.object({ name: z.string().min(1).max(140), description: z.string().max(300).default("") });

const editFields = {
  description: z.string().max(750).optional().describe("The business description. Send an empty string to clear it."),
  hours: z.array(hourPeriod).max(21).optional().describe("Every opening period of the week. Up to 3 per day. Send an empty list to remove the hours."),
  services: z.array(service).max(200).optional().describe("The full list of free-form services. Services Google keeps in its own catalogue stay as they are."),
};

const editOutput = z.object({
  description: z.string().optional(),
  hours: z.array(z.object({ day: z.enum(DAYS), opens: z.string(), closes: z.string() })).optional(),
  services: z.array(z.object({ name: z.string(), description: z.string() })).optional(),
});

const listingOutput = z.object({
  title: z.string(),
  description: z.string(),
  category: z.string().nullable(),
  hours: z.array(z.object({ day: z.enum(DAYS), opens: z.string(), closes: z.string() })),
  services: z.array(z.object({ name: z.string(), description: z.string() })),
  structuredServices: z.number(),
  servicesEditable: z.boolean(),
  mapsLink: z.string().nullable(),
});

const servicesView = (items: readonly GoogleService[]) => items.map((s) => ({ name: s.name, description: s.description }));

function editInput(args: Record<string, unknown>): Edit {
  const edit: Edit = {};
  if (typeof args.description === "string") edit.descricao = args.description;
  if (Array.isArray(args.hours)) edit.horario = (args.hours as Array<z.infer<typeof hourPeriod>>).map((p) => ({ day: p.day, opens: p.opens, closes: p.closes }));
  if (Array.isArray(args.services)) edit.servicos = (args.services as Array<z.infer<typeof service>>).map((s) => ({ name: s.name, description: s.description }));
  return edit;
}

function editView(edit: Edit) {
  return {
    ...(edit.descricao !== undefined ? { description: edit.descricao } : {}),
    ...(edit.horario ? { hours: edit.horario.map((p) => ({ day: p.day, opens: p.opens, closes: p.closes })) } : {}),
    ...(edit.servicos ? { services: servicesView(edit.servicos) } : {}),
  };
}

function listingView(listing: GoogleListing) {
  return {
    title: listing.title,
    description: listing.description,
    category: listing.category,
    hours: listing.hours.map((p) => ({ day: p.day, opens: p.opens, closes: p.closes })),
    services: servicesView(listing.services),
    structuredServices: listing.structuredCount,
    servicesEditable: listing.canServices,
    mapsLink: listing.linkMaps,
  };
}

function listingFailure(code: string): never {
  if (code === "nada") return fail("listing_nada");
  if (code === "sem_vinculo" || code === "confirmar" || EDIT_ERRORS.includes(code)) return fail(code);
  if (code === "outro_vinculo") return fail("confirmar");
  return fail(`g_${code}`);
}

async function writerOn(context: AccountContext, args: Record<string, unknown>): Promise<LinkedBusiness> {
  const business = await linkedBusiness(context, args);
  await requireKeyWriter(context, business.id);
  return business;
}

async function requireConnection(accountId: string, business: LinkedBusiness): Promise<void> {
  if ((await listingConnection(accountId)).type !== "conectado") fail("g_token");
  if (!business.googleLocation) fail("sem_vinculo");
}

async function saveEdit(context: AccountContext, args: Record<string, unknown>, edit: Edit) {
  const business = await writerOn(context, args);
  const saved = await saveListing(context.accountId, business, String(args.language), { input: edit, signature: args.signature, confirmed: args.confirm, local: business.googleLocation });
  if (!saved.ok && saved.error === "indisponivel" && (await listingConnection(context.accountId)).type !== "conectado") return fail("g_token");
  if (!saved.ok) return listingFailure(saved.error);
  return { listing: listingView(saved.listing) };
}

const previewGoogleListing = defineAction({
  name: "preview_google_listing",
  description: "Check an edit of the Google listing (description, opening hours, services) and get the signature that save_google_listing needs. Free. Nothing is sent to Google.",
  scope: "run",
  method: "POST",
  path: "/google-listing/preview",
  input: z.object({ ...editFields, profile_id: listingProfileId }),
  output: z.object({ edit: editOutput.describe("The edit as it will be sent, after clean-up."), signature: z.string().describe("Pass it to save_google_listing with the same edit and the same profile_id.") }),
  async run(context, args) {
    const business = await writerOn(context, args);
    const preview = prepareListing(context.accountId, business, editInput(args));
    if (!preview.ok) return listingFailure(preview.error);
    return { edit: editView(preview.edit), signature: preview.signature };
  },
});

const saveGoogleListing = defineAction({
  name: "save_google_listing",
  description: "Save an edit of the Google listing that preview_google_listing checked. Send the same fields and its signature. This changes what the public sees on Google, so confirm must be true. Needs Google Business connected.",
  scope: "run",
  method: "POST",
  path: "/google-listing",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    ...editFields,
    signature: z.string().min(1).max(200).describe("signature from preview_google_listing for this same edit."),
    confirm: z.literal(true).describe("Must be true. The change goes public on Google."),
    language,
    profile_id: listingProfileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ listing: listingOutput.describe("The listing as Google has it after the change.") }),
  async run(context, args) {
    return saveEdit(context, args, editInput(args));
  },
});

const importGoogleServices = defineAction({
  name: "import_google_services",
  description: "Add the services that are on the Google listing but missing from the app's service list. Free. Nothing changes on Google. Needs Google Business connected.",
  scope: "write",
  method: "POST",
  path: "/services/import",
  input: z.object({ language, profile_id: listingProfileId }),
  output: z.object({ added: z.number().describe("Services added to the app list."), onGoogle: z.number().describe("Free-form services on the Google listing.") }),
  async run(context, args) {
    const business = await writerOn(context, args);
    await requireConnection(context.accountId, business);
    const done = await readServicesFromGoogle(context.accountId, business, String(args.language), () => randomBytes(8).toString("hex"));
    if (!done.ok) return fail(done.error === "ilegivel" || done.error === "cheio" ? done.error : `g_${done.error}`);
    return { added: done.added, onGoogle: done.onGoogle };
  },
});

const previewGoogleServices = defineAction({
  name: "preview_google_services",
  description: "Compare the app's service list with the Google listing and get the full list to send, with the signature send_google_services needs. Free. Nothing changes on Google. Answers 409 nothing_changed when every service is already there.",
  scope: "run",
  method: "POST",
  path: "/services/google/preview",
  input: z.object({ language, profile_id: listingProfileId }),
  output: z.object({
    newServices: z.array(z.object({ name: z.string(), description: z.string() })).describe("Services of the app list that Google does not have yet."),
    onGoogle: z.number(),
    structuredServices: z.number(),
    services: z.array(z.object({ name: z.string(), description: z.string() })).describe("The full list to send to send_google_services."),
    signature: z.string(),
  }),
  async run(context, args) {
    const business = await writerOn(context, args);
    await requireConnection(context.accountId, business);
    const preview = await prepareServicesSubmit(context.accountId, business, String(args.language));
    if (!preview.ok) return preview.error === "nada" ? fail("servicos_nada") : listingFailure(preview.error);
    return { newServices: servicesView(preview.newServices), onGoogle: preview.onGoogle, structuredServices: preview.structuredCount, services: servicesView(preview.services), signature: preview.signature };
  },
});

const sendGoogleServices = defineAction({
  name: "send_google_services",
  description: "Send the service list that preview_google_services returned to the Google listing. This changes what the public sees on Google, so confirm must be true. Needs Google Business connected.",
  scope: "run",
  method: "POST",
  path: "/services/google",
  idempotency: "replay",
  destructive: true,
  input: z.object({
    services: z.array(service).min(1).max(200).describe("services from preview_google_services, unchanged."),
    signature: z.string().min(1).max(200),
    confirm: z.literal(true).describe("Must be true. The services go public on Google."),
    language,
    profile_id: listingProfileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ listing: listingOutput }),
  async run(context, args) {
    return saveEdit(context, args, { servicos: editInput(args).servicos ?? [] });
  },
});

export const LISTING_ACTIONS: AccountAction[] = [previewGoogleListing, saveGoogleListing, importGoogleServices, previewGoogleServices, sendGoogleServices];
