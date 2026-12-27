import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "test-ledger-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ledger.db")}`;
process.env.DATAFORSEO_LOGIN = "login-of-this-test";
process.env.DATAFORSEO_PASSWORD = "password-of-this-test";
delete process.env.BILLING;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, stdio: "ignore" });
process.chdir(directory);

export const { db } = await import("@/platform/db/db");

export const START_BALANCE = 1_000;

export async function payingAccount(balance = START_BALANCE): Promise<{ accountId: string; profileId: string }> {
  const account = await db.account.create({ data: { name: "Paying account" } });
  await db.creditBalance.create({ data: { accountId: account.id, balance } });
  const profile = await db.googleProfile.create({
    data: { accountId: account.id, name: "Bella Bakery", city: "Austin", category: "Bakery", site: "https://bella.example", placeId: "ChIJ-bella-bakery", mapsLink: "https://www.google.com/maps/@30.27,-97.74,15z", source: "manual", favorite: true },
  });
  return { accountId: account.id, profileId: profile.id };
}

export async function balanceOf(accountId: string): Promise<number> {
  return (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
}

export async function movementsOf(accountId: string): Promise<Array<{ reference: string; credits: number }>> {
  return db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { reference: true, credits: true } });
}

export type Writes = { on?: ReadonlyArray<"INSERT" | "UPDATE">; when?: string };

export async function whileTableRefuses<T>(table: string, run: () => Promise<T>, { on = ["INSERT", "UPDATE"], when = "TRUE" }: Writes = {}): Promise<T> {
  for (const write of on) await db.$executeRawUnsafe(`CREATE TRIGGER refuse_${write}_${table} BEFORE ${write} ON ${table} WHEN ${when} BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`);
  try {
    return await run();
  } finally {
    for (const write of on) await db.$executeRawUnsafe(`DROP TRIGGER refuse_${write}_${table}`);
  }
}

export const whileRefundsAreRefused = <T>(run: () => Promise<T>) => whileTableRefuses("movimentos_credito", run, { on: ["INSERT"], when: "NEW.tipo = 'reembolso'" });

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});
