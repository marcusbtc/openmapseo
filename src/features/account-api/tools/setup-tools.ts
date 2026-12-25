import "server-only";

import { z } from "zod";

import { roleOf } from "@/platform/auth/admin-role";
import { locationsCsv, sortLocations } from "@/features/agency/locations";
import { readLocations } from "@/features/agency/locations-store";
import { extensionOpen } from "@/features/extension/access";
import { issueForAccount } from "@/features/extension/connect";
import { connectProfile } from "@/features/gbp/charges";
import { paraCsv } from "@/features/leads/csv";
import { readSearch } from "@/features/leads/run";
import { BUG_FREQUENCIES, BUG_SCREENS, MAX_EXTRA, MAX_TEXT, MIN_TEXT } from "@/features/reports/bug-report/bug-options";
import { readBugReportFields } from "@/features/reports/bug-report/bug";
import { deliverBugReport } from "@/features/reports/bug-report/bug-send";
import { publicUrl } from "@/platform/config";
import { prisma } from "@/platform/db/prisma";
import { setPrimary } from "@/features/businesses/locations-store";
import { englishTranslator } from "@/platform/i18n/translator";
import { accountHasPaid } from "@/platform/selling/account";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { keyOwner } from "@/features/account-api/owner";
import { fail, idempotencyKey, isoDate } from "@/features/account-api/shared";
import { CHECKOUT_ACTIONS } from "@/features/account-api/tools/purchase-tools";

const setMainProfile = defineAction({
  name: "set_main_profile",
  description: "Make a profile the main one: the one actions use when profile_id is left out, and the Google business the connection works on when the profile is linked to Google. The business each person opens in the app does not change. Needs a key from an owner or manager. Free.",
  scope: "write",
  method: "POST",
  path: "/profiles/{id}/main",
  input: z.object({ id: z.string().min(1).max(64).describe("Profile id from list_profiles.") }),
  output: z.object({ id: z.string(), name: z.string(), main: z.literal(true), googleLinked: z.boolean().describe("true when the profile is a business of the Google connection, so Google actions now work on it.") }),
  async run(context, args) {
    const id = String(args.id);
    const profile = await prisma.googleProfile.findFirst({ where: { id, accountId: context.accountId, active: true }, select: { id: true, name: true, googleLocation: true } });
    if (!profile) return fail("sem_perfil");
    const done = await setPrimary(context.accountId, profile.id);
    if (!done.ok) return fail("sem_perfil");
    return { id: profile.id, name: profile.name, main: true as const, googleLinked: profile.googleLocation !== null };
  },
});

const connectProfileAction = defineAction({
  name: "connect_profile",
  description: "Add a business profile to the account from its name, city and Google Maps link. Only the first profile of an account becomes the main one. Spends the connectProfile price in get_credits. Send idempotency_key so a retry does not add it twice.",
  scope: "run",
  method: "POST",
  path: "/profiles",
  idempotency: "replay",
  input: z.object({
    name: z.string().max(200).default("").describe("Business name. Needs 2 characters unless maps_link is sent."),
    city: z.string().max(100).default(""),
    maps_link: z.string().max(2000).default("").describe("Google Maps link of the business."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    id: z.string().describe("Pass it as profile_id."),
    name: z.string(),
    city: z.string().nullable(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    website: z.string().nullable(),
    category: z.string().nullable(),
    placeId: z.string().nullable(),
    mapsLink: z.string().nullable(),
    main: z.boolean(),
    lookupFailed: z.boolean().describe("true when the business lookup did not answer and the profile keeps what was sent."),
    creditsCharged: z.number(),
  }),
  async run(context, args) {
    const done = await connectProfile(context.accountId, { nome: String(args.name), cidade: String(args.city), link: String(args.maps_link) }, { makeMain: false });
    if (!done.ok) return fail(done.codigo === "saldo" ? "saldo" : `conectar_${done.codigo}`);
    const p = done.profile;
    return { id: p.id, name: p.nome, city: p.cidade, address: p.endereco, phone: p.telefone, website: p.site, category: p.categoria, placeId: p.placeId, mapsLink: p.linkMaps, main: p.favorite, lookupFailed: done.warningCode !== null, creditsCharged: done.credits };
  },
});

const getExtensionCode = defineAction({
  name: "get_extension_code",
  description: "The download address of the Chrome extension, and a pairing code valid for 7 days. Only extension 0.3.0 and older ask for the code: newer ones use the session of the app in the same browser. Free. Only for accounts that may use the extension, as in the app.",
  scope: "write",
  method: "POST",
  path: "/extension/code",
  input: z.object({}),
  output: z.object({ code: z.string().describe("For extension 0.3.0 and older."), expiresAt: isoDate, downloadUrl: z.string() }),
  async run(context) {
    const owner = await keyOwner(context);
    const admin = owner !== null && roleOf(owner.email) === "SUPER_ADMIN";
    if (!extensionOpen({ admin, paid: await accountHasPaid(context.accountId) })) return fail("extensao_fechada");
    const issued = await issueForAccount(context.accountId, owner?.userId ?? null);
    if (!issued.ok) return fail("extensao_chave");
    return { code: issued.token, expiresAt: new Date(issued.exp * 1000).toISOString(), downloadUrl: `${(await publicUrl()).replace(/\/+$/, "")}/api/extension-download` };
  },
});

const sendBugReportAction = defineAction({
  name: "send_bug_report",
  description: "Send a bug report to the people who run this server, by email or Telegram, from the person who created this key. Free. Up to 5 per hour.",
  scope: "write",
  method: "POST",
  path: "/bug-reports",
  input: z.object({
    what_happened: z.string().min(MIN_TEXT).max(MAX_TEXT),
    where: z.enum(BUG_SCREENS).describe("Screen where it happened."),
    how_often: z.enum(BUG_FREQUENCIES),
    expected: z.string().max(MAX_EXTRA).default(""),
    steps: z.string().max(MAX_EXTRA).default(""),
    include_technical: z.boolean().default(true).describe("Add the app version and the profile name."),
  }),
  output: z.object({ sent: z.literal(true) }),
  async run(context, args) {
    const owner = await keyOwner(context);
    const account = owner ? null : await prisma.account.findUnique({ where: { id: context.accountId }, select: { email: true, name: true } });
    const read = readBugReportFields({ oQue: args.what_happened, onde: args.where, frequencia: args.how_often, esperado: args.expected, passos: args.steps, tecnico: args.include_technical });
    if (!read.ok) return fail(`bug_${read.erro}`);
    const sender = { id: owner?.userId ?? context.key.id, email: owner?.email ?? account?.email ?? "", nome: owner?.name ?? account?.name ?? null, accountId: context.accountId };
    const sent = await deliverBugReport(sender, read.bugReport, `account API key ${context.key.prefix}`);
    if (!sent.ok) return fail(`bug_${sent.codigo}`);
    return { sent: true as const };
  },
});

const csvOutput = z.object({ filename: z.string(), csv: z.string().describe("The CSV text. REST answers it as text/csv; MCP returns it as the tool text.") });

const exportLeadSearchCsv = defineAction({
  name: "export_lead_search_csv",
  description: "The businesses of one lead search as CSV, the same file the app downloads: name, category, address, phone, website, rating, reviews, claimed, Place ID and Google Maps link.",
  scope: "read",
  method: "GET",
  path: "/lead-searches/{id}/csv",
  format: "csv",
  input: z.object({ id: z.string().min(1).max(64).describe("Search id from list_lead_searches.") }),
  output: csvOutput,
  async run({ accountId }, args) {
    const items = await readSearch(accountId, String(args.id));
    if (!items) return fail("nao_achou");
    return { filename: `leads-${String(args.id).slice(0, 40)}.csv`, csv: paraCsv(items) };
  },
});

const exportLocationsCsv = defineAction({
  name: "export_locations_csv",
  description: "Every location of the account as CSV, the same file the app downloads: location, city, category, group, status, health, rating, reviews, last reading and team.",
  scope: "read",
  method: "GET",
  path: "/locations/csv",
  format: "csv",
  input: z.object({}),
  output: csvOutput,
  async run({ accountId }) {
    const t = englishTranslator("app.locais");
    const rows = sortLocations(await readLocations(accountId, true), "precisa", "en");
    const header = ["colLocation", "colCity", "colCategory", "colGroup", "colStatus", "colHealth", "colRating", "colReviews", "colRead", "colTeam"].map((k) => t(k));
    return { filename: `locations-${new Date().toISOString().slice(0, 10)}.csv`, csv: `\uFEFF${locationsCsv(rows, header, (state) => t(`state.${state}`))}` };
  },
});

export const SETUP_ACTIONS: AccountAction[] = [setMainProfile, connectProfileAction, getExtensionCode, sendBugReportAction, ...CHECKOUT_ACTIONS, exportLeadSearchCsv, exportLocationsCsv];
