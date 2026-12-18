import { randomBytes } from "node:crypto";

import { db } from "@/platform/db/db";

import { queryProfile } from "./profile";
import { execute, issuePairing, tokenFromHeader, type Store, type Entry } from "./service";
import { accountLabel } from "./label";
import { openToken, envKey } from "./token";
import { accountHasPaid } from "@/features/paywall/store";
import { saveExtensionList } from "@/features/leads/run";

import { extensionOpen } from "./access";
import { accountWithAdmin } from "./admin";
import { pairingKey } from "./pairing-key";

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

export async function issueForAccount(accountId: string) {
  const key = envKey(process.env.OPENMAPSEO_EXTENSION_PRIVATE_KEY);
  if (!key) return { ok: false as const, code: "no-key" as const };
  const jti = randomBytes(16).toString("base64url");
  return issuePairing(accountId, { now: Date.now(), privateKey: key.privateKey, store: dbStore, jti });
}

async function allowedToken(token: string, publicValue: Uint8Array): Promise<boolean> {
  const open = openToken(token, publicValue, Date.now());
  if (!open.ok) return true;
  const entry = await dbStore.read(open.jti);
  if (!entry) return true;
  const [users, paid] = await Promise.all([db.user.findMany({ where: { accountId: entry.accountId }, select: { email: true } }), accountHasPaid(entry.accountId)]);
  return extensionOpen({ admin: accountWithAdmin(users.map((u) => u.email)), paid });
}

export async function executeRequest(method: "GET" | "POST", action: string, req: Request) {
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
          creditBalance: { select: { balance: true } },
          users: { select: { name: true, lastName: true }, orderBy: { createdAt: "asc" }, take: 1 },
        },
      });
      if (!row) return null;
      const person = row.users[0];
      const personName = [person?.name, person?.lastName].filter(Boolean).join(" ");
      return { name: accountLabel(row.name, personName), balance: row.creditBalance?.balance ?? 0 };
    },
    profile(request) {
      return queryProfile(request, {
        fetch,
        login: process.env.DATAFORSEO_LOGIN?.trim() ?? "",
        password: process.env.DATAFORSEO_PASSWORD?.trim() ?? "",
      });
    },
    async annotate(bugReport) {
      const id = randomBytes(8).toString("base64url");
      await db.config.create({ data: { key: `extension.bug-report.${id}`, value: JSON.stringify(bugReport) } });
    },
    saveLeads: saveExtensionList,
  });
}
