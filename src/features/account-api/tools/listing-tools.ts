import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { listingConnection, prepareListing, prepareServicesSubmit, readServicesFromGoogle, saveListing } from "@/platform/google-business/google-listing";
import { DAYS, type Edit, type GoogleListing, type GoogleService } from "@/platform/google-business/listing";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { requireKeyWriter } from "@/features/account-api/owner";
import { accountProfile, checkGoogleProfile, fail, googleProfileId, idempotencyKey, language } from "@/features/account-api/shared";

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

const servicesView = (items: readonly GoogleService[]) => items.map((s) => ({ name: s.nome, description: s.descricao }));

function editInput(args: Record<string, unknown>): Edit {
  const edit: Edit = {};
  if (typeof args.description === "string") edit.descricao = args.description;
  if (Array.isArray(args.hours)) edit.horario = (args.hours as Array<z.infer<typeof hourPeriod>>).map((p) => ({ dia: p.day, abre: p.opens, fecha: p.closes }));
  if (Array.isArray(args.services)) edit.servicos = (args.services as Array<z.infer<typeof service>>).map((s) => ({ nome: s.name, descricao: s.description }));
  return edit;
}

function editView(edit: Edit) {
  return {
    ...(edit.descricao !== undefined ? { description: edit.descricao } : {}),
    ...(edit.horario ? { hours: edit.horario.map((p) => ({ day: p.dia, opens: p.abre, closes: p.fecha })) } : {}),
    ...(edit.servicos ? { services: servicesView(edit.servicos) } : {}),
  };
}

function listingView(listing: GoogleListing) {
  return {
    title: listing.titulo,
    description: listing.descricao,
    category: listing.categoria,
    hours: listing.horario.map((p) => ({ day: p.dia, opens: p.abre, closes: p.fecha })),
    services: servicesView(listing.servicos),
    structuredServices: listing.estruturados,
    servicesEditable: listing.canServices,
    mapsLink: listing.linkMaps,
  };
}

function listingFailure(code: string): never {
  if (code === "nada") return fail("listing_nada");
  if (code === "confirmar" || EDIT_ERRORS.includes(code)) return fail(code);
  return fail(`g_${code}`);
}

async function writerOnMain(context: AccountContext): Promise<void> {
  const main = await accountProfile(context.accountId).catch(() => null);
  await requireKeyWriter(context, main?.id);
}

async function requireConnection(accountId: string, args: Record<string, unknown>): Promise<void> {
  await checkGoogleProfile(accountId, args);
  if ((await listingConnection(accountId)).tipo !== "conectado") fail("g_token");
}

async function saveEdit(context: AccountContext, args: Record<string, unknown>, edit: Edit) {
  await writerOnMain(context);
  await checkGoogleProfile(context.accountId, args);
  const saved = await saveListing(context.accountId, String(args.language), { input: edit, assinatura: args.signature, confirmed: args.confirm });
  if (!saved.ok && saved.erro === "indisponivel" && (await listingConnection(context.accountId)).tipo !== "conectado") return fail("g_token");
  if (!saved.ok) return listingFailure(saved.erro);
  return { listing: listingView(saved.ficha) };
}

const previewGoogleListing = defineAction({
  name: "preview_google_listing",
  description: "Check an edit of the Google listing (description, opening hours, services) and get the signature that save_google_listing needs. Free. Nothing is sent to Google.",
  scope: "run",
  method: "POST",
  path: "/google-listing/preview",
  input: z.object(editFields),
  output: z.object({ edit: editOutput.describe("The edit as it will be sent, after clean-up."), signature: z.string().describe("Pass it to save_google_listing with the same edit.") }),
  async run(context, args) {
    await writerOnMain(context);
    const preview = prepareListing(context.accountId, editInput(args));
    if (!preview.ok) return listingFailure(preview.erro);
    return { edit: editView(preview.edit), signature: preview.assinatura };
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
    profile_id: googleProfileId,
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
  input: z.object({ language, profile_id: googleProfileId }),
  output: z.object({ added: z.number().describe("Services added to the app list."), onGoogle: z.number().describe("Free-form services on the Google listing.") }),
  async run(context, args) {
    await writerOnMain(context);
    await requireConnection(context.accountId, args);
    const done = await readServicesFromGoogle(context.accountId, String(args.language), () => randomBytes(8).toString("hex"));
    if (!done.ok) return fail(done.erro === "ilegivel" || done.erro === "cheio" ? done.erro : `g_${done.erro}`);
    return { added: done.added, onGoogle: done.onGoogle };
  },
});

const previewGoogleServices = defineAction({
  name: "preview_google_services",
  description: "Compare the app's service list with the Google listing and get the full list to send, with the signature send_google_services needs. Free. Nothing changes on Google. Answers 409 nothing_changed when every service is already there.",
  scope: "run",
  method: "POST",
  path: "/services/google/preview",
  input: z.object({ language, profile_id: googleProfileId }),
  output: z.object({
    newServices: z.array(z.object({ name: z.string(), description: z.string() })).describe("Services of the app list that Google does not have yet."),
    onGoogle: z.number(),
    structuredServices: z.number(),
    services: z.array(z.object({ name: z.string(), description: z.string() })).describe("The full list to send to send_google_services."),
    signature: z.string(),
  }),
  async run(context, args) {
    await writerOnMain(context);
    await requireConnection(context.accountId, args);
    const preview = await prepareServicesSubmit(context.accountId, String(args.language));
    if (!preview.ok) return preview.erro === "nada" ? fail("servicos_nada") : listingFailure(preview.erro);
    return { newServices: servicesView(preview.novos), onGoogle: preview.onGoogle, structuredServices: preview.estruturados, services: servicesView(preview.servicos), signature: preview.assinatura };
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
    profile_id: googleProfileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ listing: listingOutput }),
  async run(context, args) {
    return saveEdit(context, args, { servicos: editInput(args).servicos ?? [] });
  },
});

export const LISTING_ACTIONS: AccountAction[] = [previewGoogleListing, saveGoogleListing, importGoogleServices, previewGoogleServices, sendGoogleServices];
