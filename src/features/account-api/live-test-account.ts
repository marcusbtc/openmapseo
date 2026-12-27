import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before } from "node:test";
import { fileURLToPath } from "node:url";

export const retryKey = (name: string) => `retry-${name}`;

const requestStub = new URL("./request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "account-api-"));
const localDatabase = path.join(root, "dados", "app.db");
const database = path.join(directory, "app.db");

function pushSchema() {
  execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, stdio: "ignore" });
}

process.env.DATABASE_URL = `file:${database}`;
delete process.env.DATAFORSEO_LOGIN;
delete process.env.DATAFORSEO_PASSWORD;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.STRIPE_SECRET_KEY;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

if (existsSync(localDatabase)) {
  copyFileSync(localDatabase, database);
  try {
    pushSchema();
  } catch {
    rmSync(database, { force: true });
    pushSchema();
  }
} else {
  pushSchema();
}
process.chdir(directory);

export const { db } = await import("@/platform/db/db");
const { MAIN_FIRST } = await import("@/features/businesses/main-id");
const { AccountApiError, actionByName } = await import("./tools");
const { runAccountAction } = await import("./run");
const { generateAccountKey } = await import("./keys");

export type Context = Parameters<typeof runAccountAction>[0];
export type Json = Record<string, unknown>;

export let context: Context;
export let secondProfileId = "";
export let mainProfileId = "";
export const bearer: Record<string, string> = {};

export async function createKey(accountId: string, name: string, createdById: string | null = null): Promise<Context["key"]> {
  const generated = generateAccountKey();
  bearer[name] = generated.key;
  return db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes: ["read", "write", "run", "billing"], createdById } });
}

export async function call(name: string, args: Json = {}): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await runAccountAction({ accountId: context.accountId, key: { ...context.key, id: `${context.key.id}-${name}` }, locked: false }, action, args)) as Json;
}

export async function failureOf(run: Promise<unknown>): Promise<{ status: number; code: string; message: string }> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return { status: error.status, code: error.code, message: error.message };
    throw error;
  }
  return { status: 200, code: "ok", message: "" };
}

before(async () => {
  let profile = await db.googleProfile.findFirst({ where: { active: true }, orderBy: MAIN_FIRST });
  if (!profile) {
    const account = await db.account.create({ data: { name: "Test account" } });
    profile = await db.googleProfile.create({ data: { accountId: account.id, name: "Test bakery", city: "Austin", site: "https://example.com", placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", source: "manual", favorite: true } });
  }
  await db.googleProfile.updateMany({ where: { accountId: profile.accountId, id: { not: profile.id } }, data: { favorite: false } });
  await db.googleProfile.update({ where: { id: profile.id }, data: { favorite: true } });
  mainProfileId = profile.id;
  secondProfileId = (await db.googleProfile.create({ data: { accountId: profile.accountId, name: "Second location", city: "Dallas", source: "manual" } })).id;
  await db.creditMovement.upsert({
    where: { accountId_reference: { accountId: profile.accountId, reference: "ajuste:account-api-test" } },
    create: { accountId: profile.accountId, type: "ajuste", credits: 0, item: "ajuste:account-api-test", reference: "ajuste:account-api-test", balanceAfter: 0 },
    update: { credits: 0 },
  });
  const owner = await db.user.create({ data: { accountId: profile.accountId, name: "Key owner", email: `key-owner-${Date.now()}@example.com`, passwordHash: "unused", role: "dono" } });
  context = { accountId: profile.accountId, key: await createKey(profile.accountId, "main", owner.id), locked: false };
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});
