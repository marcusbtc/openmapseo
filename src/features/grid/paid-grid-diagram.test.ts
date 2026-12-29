import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { db, payingAccount } from "@/platform/credits/test-ledger";
import { serverStopsDuring, whileProvidersAreDown } from "@/features/gbp/paid-features/world";

import { sequencePaths } from "../../../scripts/diagram-paths.mjs";
import { everyModel, mermaidOf, section } from "../../../scripts/diagrams.mjs";

const { refundInterruptedCharges } = await import("@/features/gbp/interrupted-charges");
const { runProfileGrid } = await import("./store");

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const TWO_HOURS_MS = 7_200_000;
const LEFT_OUT_ON_PURPOSE = "ProviderCall";
const POINTS_REFUSED = 2;

const tables = everyModel(ROOT);
const [drawing] = mermaidOf(section(readFileSync(`${ROOT}docs/diagrams.md`, "utf8"), "A paid read"));
const drawnPaths = sequencePaths(drawing!, ["db", "maps"]).map((path) => steps(path.flat()));

const seen: string[] = [];
await db.$executeRawUnsafe("CREATE TABLE seen (step INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)");
for (const { name, table } of tables)
  for (const write of ["INSERT", "UPDATE"]) await db.$executeRawUnsafe(`CREATE TRIGGER seen_${write}_${table} AFTER ${write} ON ${table} BEGIN INSERT INTO seen (name) VALUES ('${name}'); END`);

let pointsRefused = 0;
const provider = globalThis.fetch;
globalThis.fetch = async (address, init) => {
  const url = String(address);
  const asked = url.includes("my_business_info") ? "my_business_info" : url.endsWith("google/maps/task_post") ? "google/maps" : null;
  if (asked) await db.$executeRawUnsafe("INSERT INTO seen (name) VALUES (?)", asked);
  const answer = await provider(address, init);
  if (asked !== "google/maps" || !answer.ok) return answer;
  const tasks = (JSON.parse(String(init?.body)) as unknown[]).map((_, index) => ({ id: `task-${index}`, cost: 0, status_code: index < pointsRefused ? 40000 : 20100 }));
  return Response.json({ status_code: 20000, tasks });
};

function steps(names: string[]): string[] {
  return names.filter((name, index) => name !== LEFT_OUT_ON_PURPOSE && !(name === names[index - 1] && tables.some((table) => table.name === name)));
}

async function recorded(work: () => Promise<unknown>): Promise<string[]> {
  await db.$executeRawUnsafe("DELETE FROM seen");
  await work();
  const rows = await db.$queryRawUnsafe<Array<{ name: string }>>("SELECT name FROM seen ORDER BY step");
  const path = steps(rows.map(({ name }) => name));
  seen.push(path.join(" "));
  return path;
}

async function customer(balance?: number) {
  const { accountId, profileId } = await payingAccount(balance);
  const ask = (key: string) => runProfileGrid(accountId, profileId, { palavra: "bakery", tamanho: 3, chave: key, idioma: "en", level: "standard", trackingId: null });
  return { accountId, ask };
}

const isDrawn = (path: string[]) => assert.ok(drawnPaths.some((drawn) => drawn.join(" ") === path.join(" ")), `docs/diagrams.md has no way through "A paid read" with: ${path.join(", ")}`);

describe("the diagram of a paid read has the order of the real code", () => {
  it("when the grid arrives, and when the same key comes again", async () => {
    const { ask } = await customer();
    isDrawn(await recorded(() => ask("diagram-0001")));
    isDrawn(await recorded(() => ask("diagram-0002")));
    assert.deepEqual(await recorded(() => ask("diagram-0002")), []);
  });

  it("when the balance is too low", async () => {
    const { ask } = await customer(0);
    isDrawn(await recorded(() => ask("diagram-0003")));
  });

  it("when some points fail twice", async () => {
    const { ask } = await customer();
    await ask("diagram-0004");
    pointsRefused = POINTS_REFUSED;
    isDrawn(await recorded(() => ask("diagram-0005")).finally(() => (pointsRefused = 0)));
  });

  it("when some points fail once", async () => {
    const { ask } = await customer();
    await ask("diagram-0006");
    pointsRefused = POINTS_REFUSED;
    const inner = globalThis.fetch;
    let posts = 0;
    globalThis.fetch = (address, init) => {
      if (String(address).endsWith("task_post") && (posts += 1) === 2) pointsRefused = 0;
      return inner(address, init);
    };
    isDrawn(await recorded(() => ask("diagram-0007")).finally(() => (globalThis.fetch = inner)));
  });

  it("when a key with an open charge comes again and the balance is empty", async () => {
    const { accountId, ask } = await customer();
    await ask("diagram-0012");
    await serverStopsDuring(() => ask("diagram-0013"));
    await db.creditBalance.update({ where: { accountId }, data: { balance: 0 } });
    assert.deepEqual(await ask("diagram-0013"), { ok: false, codigo: "em_andamento" });
    assert.ok(drawing!.indexOf("the charge of this key is open") < drawing!.indexOf("the balance is too low"));
  });

  it("when the provider is down", async () => {
    const { ask } = await customer();
    await ask("diagram-0008");
    isDrawn(await recorded(() => whileProvidersAreDown(() => ask("diagram-0009"))));
  });

  it("when the server stops, and the hourly job gives the credits back", async () => {
    await db.account.deleteMany();
    const { ask } = await customer();
    await ask("diagram-0011");
    await recorded(() => serverStopsDuring(() => ask("diagram-0010")));
    seen.pop();
    const stopped = await db.$queryRawUnsafe<Array<{ name: string }>>("SELECT name FROM seen ORDER BY step");
    const open = await recorded(() => ask("diagram-0010"));
    isDrawn(open);
    const job = await recorded(() => refundInterruptedCharges(new Date(Date.now() + TWO_HOURS_MS)));
    seen.pop();
    isDrawn(steps([...stopped.map(({ name }) => name), ...job]));
  });

  it("and has no step that never happens", () => {
    const happened = new Set(seen.flatMap((path) => path.split(" ")));
    assert.deepEqual(drawnPaths.flat().filter((step) => !happened.has(step)), []);
  });
});
