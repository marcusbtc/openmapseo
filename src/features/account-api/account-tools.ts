import "server-only";

import { z } from "zod";

import { PURCHASE_PATH } from "@/features/billing/purchase";
import { createPortalSession } from "@/features/billing/stripe/offer-checkout";
import { connectNetwork } from "@/features/connections/accounts";
import { readMonth, readTimeZone } from "@/features/credit-history/model";
import { creditMovementsCsv } from "@/features/credit-history/store";
import { activeAgents, grantOwner, revokeGrant } from "@/features/mcp-auth/store";
import { redirectHost } from "@/features/mcp-auth/redirect-uri";
import { can, type TeamRole } from "@/features/team/roles";
import { publicUrl } from "@/platform/config";
import { prisma } from "@/platform/db/prisma";
import { englishTranslator } from "@/platform/i18n/translator";

import { defineAction, type AccountAction, type AccountContext } from "./action";
import { AccountApiError, failure } from "./failures";
import { keyOwner, requireBillingManager, requireKeyOwner, type KeyOwner } from "./owner";
import { MOVEMENT_TYPE_LIST, type MovementType } from "./price-names";
import { ACCOUNT_SCOPES } from "./scopes";
import { fail, flag, isoDate } from "./shared";

const ROLE_NAMES = { dono: "owner", gerente: "manager", analista: "analyst", leitor: "viewer" } as const satisfies Record<TeamRole, string>;
const NO_PERSON = new AccountApiError(403, "no_person", "This key was not created by a person in the app, so it has no personal profile. Use a key that a person created under Connections.");
const OWNER_ONLY = new AccountApiError(403, "owner_only", "Only an account owner may do this. Use a key that an owner created in the app.");

async function person(context: AccountContext): Promise<KeyOwner> {
  const owner = await keyOwner(context);
  if (!owner) throw NO_PERSON;
  return owner;
}

const myProfile = z.object({
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable().describe("Number for WhatsApp alerts. null when not set."),
  emailNotifications: z.boolean().describe("true when this person gets alerts and notices by email."),
  role: z.enum(["owner", "manager", "analyst", "viewer"]),
});

async function profileOf(context: AccountContext) {
  const owner = await person(context);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.userId }, select: { name: true, email: true, phone: true, emailNotifications: true } });
  return { name: user.name, email: user.email, phone: user.phone?.trim() || null, emailNotifications: user.emailNotifications, role: ROLE_NAMES[owner.role] };
}

const getMyProfile = defineAction({
  name: "get_my_profile",
  description: "The person who created this key, as in My account in the app: name, email, WhatsApp number, whether email alerts are on, and their role. Free.",
  scope: "read",
  method: "GET",
  path: "/me",
  input: z.object({}),
  output: myProfile,
  async run(context) {
    return profileOf(context);
  },
});

const PHONE_DIGITS_MIN = 10;

const updateMyProfile = defineAction({
  name: "update_my_profile",
  description: "Change the name, WhatsApp number or email alerts of the person who created this key, as in My account in the app. Send only the fields to change; an empty phone removes the number. Free. The email address and the password stay in the app.",
  scope: "write",
  method: "POST",
  path: "/me",
  input: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z
      .string()
      .trim()
      .max(20)
      .transform((value) => value.replace(/[^\d+()\s-]/g, ""))
      .refine((value) => !value || value.replace(/\D/g, "").length >= PHONE_DIGITS_MIN, `phone needs at least ${PHONE_DIGITS_MIN} digits, with the country code.`)
      .optional()
      .describe("WhatsApp number with the country code, for example +1 512 555 0100. Empty to remove it."),
    email_notifications: flag.describe("true to get alerts and notices by email."),
  }),
  output: myProfile,
  async run(context, args) {
    const owner = await person(context);
    const data: { name?: string; phone?: string | null; emailNotifications?: boolean } = {};
    if (typeof args.name === "string") data.name = args.name;
    if (typeof args.phone === "string") data.phone = args.phone || null;
    if (args.email_notifications !== undefined) data.emailNotifications = args.email_notifications === true || args.email_notifications === "true";
    if (!Object.keys(data).length) throw new AccountApiError(400, "invalid_params", "Send at least one of name, phone, email_notifications.");
    await prisma.user.update({ where: { id: owner.userId }, data });
    return profileOf(context);
  },
});

const agentView = z.object({
  id: z.string().describe("Pass it to revoke_connected_agent."),
  name: z.string().describe("Name the agent gave when it connected."),
  hosts: z.array(z.string()).describe("Hosts the agent's sign-in returns to."),
  scopes: z.array(z.enum(ACCOUNT_SCOPES)),
  person: z.string().describe("Who connected it."),
  mine: z.boolean().describe("true when the person who created this key connected it."),
  connectedAt: isoDate,
  lastUsedAt: isoDate.nullable(),
});

const listConnectedAgents = defineAction({
  name: "list_connected_agents",
  description: "AI agents connected to the account by sign-in (OAuth), as in Connections in the app: name, hosts, access, who connected each one and when it was last used. Never returns a token. Owner or manager key only.",
  scope: "read",
  method: "GET",
  path: "/agents",
  input: z.object({}),
  output: z.object({ agents: z.array(agentView) }),
  async run(context) {
    const owner = await requireKeyOwner(context, "gerirConta");
    const agents = await activeAgents(context.accountId);
    return {
      agents: agents.map((agent) => ({
        id: agent.id,
        name: agent.client.name,
        hosts: [...new Set(agent.client.redirectUris.map(redirectHost))],
        scopes: agent.scopes,
        person: agent.user.name || agent.user.email,
        mine: agent.userId === owner.userId,
        connectedAt: agent.createdAt.toISOString(),
        lastUsedAt: agent.lastUsedAt?.toISOString() ?? null,
      })),
    };
  },
});

const revokeConnectedAgent = defineAction({
  name: "revoke_connected_agent",
  description: "Disconnect an AI agent from the account: its access and refresh tokens stop working at once and it must ask for access again. Owner or manager key; a manager may disconnect only the agents they connected. confirm must be true.",
  scope: "write",
  method: "POST",
  path: "/agents/{id}/revoke",
  destructive: true,
  input: z.object({ id: z.string().min(1).max(64).describe("Agent id from list_connected_agents."), confirm: z.literal(true).describe("Must be true.") }),
  output: z.object({ id: z.string(), revoked: z.literal(true) }),
  async run(context, args) {
    const owner = await requireKeyOwner(context, "gerirConta");
    const id = String(args.id);
    const connectedBy = await grantOwner(context.accountId, id);
    if (!connectedBy) return fail("nao_achou");
    if (connectedBy !== owner.userId && !can(owner.role, "gerirEquipe")) throw OWNER_ONLY;
    await revokeGrant(id);
    return { id, revoked: true as const };
  },
});

const getBillingPortalLink = defineAction({
  name: "get_billing_portal_link",
  description: "A Stripe link where a person changes the card, sees invoices or cancels the monthly plan, the same page as Manage subscription in the app. Show it to the person; it works for a short time. Free. Owner or manager key only.",
  scope: "billing",
  method: "POST",
  path: "/subscription/portal",
  input: z.object({}),
  output: z.object({ url: z.string().describe("Stripe page for the person to open.") }),
  async run(context) {
    await requireBillingManager(context);
    const portal = await createPortalSession(context.accountId, `${await publicUrl()}${PURCHASE_PATH}`);
    if (!portal.ok) throw portal.code === "chave" ? failure({ ok: false, codigo: "sem_cobranca" }) : new AccountApiError(404, "no_customer", "This account has not paid through Stripe yet, so there is nothing to manage. create_checkout starts a payment.");
    return { url: portal.url };
  },
});

const exportCreditMovementsCsv = defineAction({
  name: "export_credit_movements_csv",
  description: "The credit history as CSV, the same file the app downloads under Credits: date, type, what it was for, profile, credits, balance after and the type code (spend, refund, top_up, adjustment, payment_reversal or other), which does not change with the language. Filter by type and month as in list_credit_movements. Owner or manager key only.",
  scope: "read",
  method: "GET",
  path: "/credit-movements/csv",
  format: "csv",
  input: z.object({
    type: z.enum(MOVEMENT_TYPE_LIST).optional().describe("Only movements of this type."),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe("Only movements of this month, as YYYY-MM."),
    time_zone: z.string().min(1).max(64).optional().describe("IANA time zone of the dates and the month, such as America/Sao_Paulo. Defaults to UTC."),
  }),
  output: z.object({ filename: z.string(), csv: z.string().describe("The CSV text. REST answers it as text/csv; MCP returns it as the tool text.") }),
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const timeZone = args.time_zone === undefined ? "UTC" : readTimeZone(args.time_zone);
    if (!timeZone) throw new AccountApiError(400, "invalid_params", "time_zone is not a known IANA time zone, such as America/Sao_Paulo.");
    const month = readMonth(args.month);
    const t = englishTranslator("app.credits");
    const body = await creditMovementsCsv(
      context.accountId,
      { type: (args.type as MovementType | undefined) ?? null, month, timeZone },
      {
        header: { date: t("colDate"), type: t("colType"), what: t("colWhat"), profile: t("colProfile"), credits: t("colCredits"), balanceAfter: t("colBalance"), typeCode: t("colTypeCode") },
        label: (key) => t(`item.${key}`),
        type: (type) => t(`type.${type}`),
        account: t("noProfile"),
      },
    );
    return { filename: month ? `credits-${month}.csv` : `credits-${new Date().toISOString().slice(0, 10)}.csv`, csv: `\uFEFF${body}` };
  },
});

const connectGoogleWithToken = defineAction({
  name: "connect_google_with_token",
  description: "Connect Google Business with an access or refresh token instead of the Google sign-in link, as the manual option under Connections in the app. The token is checked first; one that does not work changes nothing. A working one replaces the current Google connection, so confirm must be true. Call test_connection first to see which Google account it belongs to. Owner or manager key only.",
  scope: "write",
  method: "POST",
  path: "/connections/google/token",
  destructive: true,
  input: z.object({
    token: z.string().min(1).max(4000).describe("Access or refresh token."),
    client_id: z.string().max(300).optional().describe("OAuth client id, needed with a refresh token of your own app."),
    client_secret: z.string().max(300).optional(),
    confirm: z.literal(true).describe("Must be true. A working token replaces the current Google connection."),
  }),
  output: z.object({ connected: z.boolean(), message: z.string() }),
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const result = await connectNetwork(context.accountId, "GOOGLE_BUSINESS", { token: args.token, clientId: args.client_id, clientSecret: args.client_secret });
    return { connected: result.ok, message: result.message };
  },
});

export const ACCOUNT_SELF_ACTIONS: AccountAction[] = [getMyProfile, updateMyProfile, listConnectedAgents, revokeConnectedAgent, connectGoogleWithToken, getBillingPortalLink, exportCreditMovementsCsv];
