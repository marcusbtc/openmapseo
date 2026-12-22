import "server-only";

import QRCode from "qrcode";
import { z } from "zod";

import { isOAuthEnabled } from "@/features/connections/oauth";
import { connectTicket } from "@/features/mcp-auth/connect-ticket";
import { GOOGLE_BUSINESSES_PATH, GOOGLE_CONNECT_PATH, GOOGLE_TARGET } from "@/features/mcp-auth/paths";
import { mayConnectAgents } from "@/features/mcp-auth/person";
import { publicUrl } from "@/platform/config";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { isoDate } from "@/features/account-api/shared";

const NETWORK = "GOOGLE_BUSINESS";
const MAX_LISTED = 200;

const GOOGLE_OFF = new AccountApiError(503, "google_not_configured", "This server has no Google sign-in app for Google Business, so the connection cannot start. The server owner sets it up.");
const MANAGER_ONLY = new AccountApiError(403, "manager_only", "Only an account owner or manager may connect Google. Use a key or a sign-in of an owner or manager.");

async function requireManager(context: AccountContext): Promise<void> {
  const userId = context.key.createdById;
  if (userId && !(await mayConnectAgents(userId, context.accountId))) throw MANAGER_ONLY;
}

async function baseUrl(): Promise<string> {
  return (await publicUrl()).replace(/\/+$/, "");
}

async function connectionState(accountId: string): Promise<{ state: "not_connected" | "dropped" | "connected"; account: string | null; connectedAt: string | null }> {
  const row = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true, createdAt: true } });
  if (!row) return { state: "not_connected", account: null, connectedAt: null };
  return { state: row.validatedAt ? "connected" : "dropped", account: row.displayName || null, connectedAt: row.createdAt.toISOString() };
}

const connectGoogleBusiness = defineAction({
  name: "connect_google_business",
  description:
    "Start connecting the account's Google Business Profile. Returns a link, and a QR code of it, for a person of this account to open in a browser: they sign in to Open Map SEO if needed, Google asks them to allow access, and the page then says they can go back to you. The link works for one hour. Then call get_google_connection until connected is true. Owner or manager only. Free.",
  scope: "write",
  method: "POST",
  path: "/connections/google/connect",
  input: z.object({}),
  output: z.object({
    url: z.string().describe("Link for the person to open in a browser."),
    expiresAt: isoDate.describe("When the link stops working."),
    alreadyConnected: z.boolean().describe("true when Google is already connected; opening the link connects it again."),
    qrSvg: z.string().describe("QR code of url as an SVG document."),
    qrPngDataUrl: z.string().describe("QR code of url as a PNG data: URL."),
  }),
  async run(context) {
    if (!isOAuthEnabled(GOOGLE_TARGET)) throw GOOGLE_OFF;
    await requireManager(context);
    const [{ ticket, expiresAt }, base, current] = await Promise.all([connectTicket(context.accountId), baseUrl(), connectionState(context.accountId)]);
    const url = `${base}${GOOGLE_CONNECT_PATH}?t=${encodeURIComponent(ticket)}`;
    const [qrSvg, qrPngDataUrl] = await Promise.all([QRCode.toString(url, { type: "svg", margin: 1 }), QRCode.toDataURL(url, { margin: 1 })]);
    return { url, expiresAt: expiresAt.toISOString(), alreadyConnected: current.state === "connected", qrSvg, qrPngDataUrl };
  },
});

const getGoogleConnection = defineAction({
  name: "get_google_connection",
  description:
    "Whether the account's Google Business Profile is connected, the Google account it uses, how many businesses Google listed and which of them are in use as profiles. Call it after connect_google_business until connected is true; a person picks the businesses to use at chooseUrl.",
  scope: "read",
  method: "GET",
  path: "/connections/google",
  input: z.object({}),
  output: z.object({
    connected: z.boolean(),
    state: z.enum(["not_connected", "dropped", "connected"]).describe("dropped: it was connected but Google stopped accepting the access; connect again."),
    account: z.string().nullable().describe("Name of the connected Google account as Google lists it."),
    connectedAt: isoDate.nullable(),
    businessesFound: z.number().describe("Businesses Google listed for the connected account."),
    businessesInUse: z.number().describe("How many of them are in use as profiles of this account."),
    inUse: z.array(z.object({ id: z.string(), title: z.string(), city: z.string().nullable() })).describe("The businesses in use, up to 200."),
    chooseUrl: z.string().describe("Page where a person picks which businesses to use."),
  }),
  async run({ accountId }) {
    const [current, found, inUse, base] = await Promise.all([
      connectionState(accountId),
      prisma.googleLocation.count({ where: { accountId } }),
      prisma.googleLocation.findMany({ where: { accountId, selected: true }, orderBy: { title: "asc" }, take: MAX_LISTED, select: { id: true, title: true, city: true } }),
      baseUrl(),
    ]);
    const used = await prisma.googleLocation.count({ where: { accountId, selected: true } });
    return {
      connected: current.state === "connected",
      state: current.state,
      account: current.account,
      connectedAt: current.connectedAt,
      businessesFound: found,
      businessesInUse: used,
      inUse,
      chooseUrl: `${base}${GOOGLE_BUSINESSES_PATH}`,
    };
  },
});

export const GOOGLE_CONNECT_ACTIONS: AccountAction[] = [connectGoogleBusiness, getGoogleConnection];
