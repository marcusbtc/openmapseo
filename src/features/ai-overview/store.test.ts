import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "ai-store-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ai.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { readAiOverviewState } = await import("./store");

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("the state of the AI overview", () => {
  it("compares each latest answer with the one right before it and counts answers per check", async () => {
    const { id: accountId } = await db.account.create({ data: { name: "AI" } });
    const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual" } });
    const save = (round: string, day: number, query: string, engine: string, cited: boolean, hasAnswer = true) =>
      db.aiOverviewCheck.create({ data: { accountId, profileId, round, query, engine, country: "US", status: "ok", hasAnswer, cited, resultJson: JSON.stringify({ hasAnswer, text: "An answer", sources: [], others: [], cited, siteIsSource: false }), doneAt: new Date(Date.UTC(2026, 11, day)) } });
    await save("first", 1, "bread", "chatgpt", false);
    await save("second", 2, "bread", "chatgpt", true);
    await save("third", 3, "Bread", "chatgpt", false);
    await save("third", 3, "bread", "google", false, false);

    const state = await readAiOverviewState(accountId, profileId);
    assert.deepEqual(state.linhas.map((row) => [row.motor, row.leitura?.cited, row.citedBefore]).sort(), [["chatgpt", false, true], ["google", false, undefined]]);
    assert.deepEqual(state.runs.map((run) => [run.run, run.verificadas, run.answered, run.citado]), [["first", 1, 1, 0], ["second", 1, 1, 1], ["third", 2, 1, 0]]);
  });
});
