import { randomBytes } from "node:crypto";

import { db } from "@/platform/db/db";

import { queryProfile, type ExtensionListing, type ProfileRequest } from "./profile";
import { execute, issuePairing, tokenFromHeader, HOURLY_LIMITS, type Entry, type ExtensionAnswer, type LimitedAction, type Store } from "./service";
import { accountLabel } from "./label";
import { openToken, envKey } from "./token";
import { readCache, writeCache } from "@/platform/google-connection/cache";
import { readBalance } from "@/features/gbp/balance";
import { withFreeLookup } from "@/features/gbp/charges";
import { accountHasPaid } from "@/platform/selling/account";
import { saveExtensionList } from "@/features/leads/run";
import { can, readRole } from "@/platform/auth/roles";
import { dataForSeoCredentials } from "@/platform/dataforseo/client";
import { limitExceeded, secondsUntilReset } from "@/platform/rate-limit";

import { extensionOpen } from "./access";
import { accountWithAdmin } from "./admin";
import { pairingKey } from "./pairing-key";

const HOUR_MS = 3_600_000;
const RECENT_LISTING_MS = 10 * 60 * 1000;

const dbStore: Store = {
  async read(jti) {
    const row = await db.config.findUnique({ where: { key: pairingKey(jti) } });
    if (!row) return null;
    return JSON.parse(row.value) as Entry;
  },
  async write(jti, entry) {
    const value = JSON.stringify(entry);
    await db.config.upsert({
      where: { key: pairingKey(jti) },
      create: { key: pairingKey(jti), value },
      update: { value },
    });
  },
};

export async function issueForAccount(accountId: string, userId: string | null) {
  const key = envKey(process.env.OPENMAPSEO_EXTENSION_PRIVATE_KEY);
  if (!key) return { ok: false as const, code: "no-key" as const };
  const jti = randomBytes(16).toString("base64url");
  return issuePairing({ accountId, userId }, { now: Date.now(), privateKey: key.privateKey, store: dbStore, jti });
}

async function mayWrite(accountId: string, userId: string): Promise<boolean> {
  const person = await db.user.findFirst({ where: { id: userId, accountId }, select: { role: true } });
  return person !== null && can(readRole(person.role), "escrever");
}

function secondsToWait(action: LimitedAction, accountId: string): number | null {
  const bucket = `extension-${action}`;
  if (!limitExceeded(bucket, accountId, HOURLY_LIMITS[action], HOUR_MS)) return null;
  return secondsUntilReset(bucket, accountId) ?? HOUR_MS / 1000;
}

async function readListing(request: ProfileRequest): Promise<ExtensionListing> {
  const key = `extension-listing:${JSON.stringify(request)}`;
  const recent = readCache<ExtensionListing>(key);
  if (recent) return recent;
  const listing = await withFreeLookup(() => queryProfile(request, { fetch, access: dataForSeoCredentials() }));
  if (listing.source === "dataforseo") writeCache(key, listing, RECENT_LISTING_MS);
  return listing;
}

async function allowedToken(token: string, publicValue: Uint8Array): Promise<boolean> {
  const open = openToken(token, publicValue, Date.now());
  if (!open.ok) return true;
  const entry = await dbStore.read(open.jti);
  if (!entry) return true;
  const [users, paid] = await Promise.all([db.user.findMany({ where: { accountId: entry.accountId }, select: { email: true } }), accountHasPaid(entry.accountId)]);
  return extensionOpen({ admin: accountWithAdmin(users.map((u) => u.email)), paid });
}

export async function executeRequest(method: "GET" | "POST", action: string, req: Request): Promise<ExtensionAnswer> {
  const key = envKey(process.env.OPENMAPSEO_EXTENSION_PRIVATE_KEY);
  if (!key) return { status: 503, body: { ok: false as const, code: "no-key" } };
  let body: unknown = null;
  if (method === "POST") body = await req.json().catch(() => null);
  const token = tokenFromHeader(req.headers.get("authorization"));
  if (token && !(await allowedToken(token, key.publicKey))) return { status: 404, body: { ok: false as const, code: "route" } };
  return execute(method, action, token, body, {
    now: Date.now(),
    publicKey: key.publicKey,
    store: dbStore,
    async account(accountId) {
      const row = await db.account.findUnique({
        where: { id: accountId },
        select: {
          name: true,
          users: { select: { name: true, lastName: true }, orderBy: { createdAt: "asc" }, take: 1 },
        },
      });
      if (!row) return null;
      const person = row.users[0];
      const personName = [person?.name, person?.lastName].filter(Boolean).join(" ");
      return { name: accountLabel(row.name, personName), balance: await readBalance(accountId) };
    },
    mayWrite,
    secondsToWait,
    profile: readListing,
    async annotate(bugReport) {
      const id = randomBytes(8).toString("base64url");
      await db.config.create({ data: { key: `extension.bug-report.${id}`, value: JSON.stringify(bugReport) } });
    },
    saveLeads: saveExtensionList,
  });
}
