import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "saved-ai-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ai.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { integrationSummary, removeIntegration, saveIntegration } = await import("@/platform/config");
const { imageAi, textAi } = await import("./saved");

const ENV = ["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL", "GEMINI_API_KEY", "GEMINI_IMAGE_MODEL"];

beforeEach(async () => {
  for (const name of ENV) delete process.env[name];
  await db.config.deleteMany();
});

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("the AI key an admin saved", () => {
  it("is off with no key and uses the server key until one is saved", async () => {
    assert.equal(await textAi(), null);
    assert.equal(await imageAi(), null);
    process.env.ANTHROPIC_API_KEY = "env-key";
    assert.deepEqual(await textAi(), { provider: "anthropic", apiKey: "env-key", model: "claude-haiku-5-5" });
    await saveIntegration("ai", "openai", { apiKey: "sk-own", model: "" });
    assert.deepEqual(await textAi(), { provider: "openai", apiKey: "sk-own", model: "gpt-6-luna" });
  });

  it("is encrypted at rest and shown only by its last four characters", async () => {
    await saveIntegration("ai", "anthropic", { apiKey: "sk-ant-very-secret-1234", model: "claude-opus-5-6" });
    const rows = await db.config.findMany();
    assert.equal(rows.some((row) => row.value.includes("very-secret")), false);
    const summary = await integrationSummary();
    assert.equal(summary.ai.active, "anthropic");
    assert.equal(summary.ai.providers.anthropic.apiKey.display, "••••1234");
    assert.equal(summary.ai.providers.anthropic.model.display, "claude-opus-5-6");
  });

  it("the last one saved writes the texts, and an empty key keeps the one saved before", async () => {
    await saveIntegration("ai", "anthropic", { apiKey: "claude-key", model: "" });
    await saveIntegration("ai", "gemini", { apiKey: "gemini-key", model: "" });
    assert.equal((await textAi())?.provider, "gemini");
    await saveIntegration("ai", "anthropic", { apiKey: "", model: "claude-opus-5-6" });
    assert.deepEqual(await textAi(), { provider: "anthropic", apiKey: "claude-key", model: "claude-opus-5-6" });
  });

  it("a Gemini key makes the images even when another AI writes, and wins over the server key", async () => {
    process.env.GEMINI_API_KEY = "env-gemini";
    assert.equal((await imageAi())?.apiKey, "env-gemini");
    await saveIntegration("ai", "gemini", { apiKey: "own-gemini", model: "gemini-3.8-flash" });
    await saveIntegration("ai", "openai", { apiKey: "sk-own", model: "" });
    assert.equal((await textAi())?.provider, "openai");
    assert.deepEqual(await imageAi(), { apiKey: "own-gemini", model: "gemini-3.1-flash-image" });
  });

  it("removing the key in use hands over to another saved key, then to the server", async () => {
    process.env.ANTHROPIC_API_KEY = "env-key";
    await saveIntegration("ai", "gemini", { apiKey: "gemini-key", model: "" });
    await saveIntegration("ai", "openai", { apiKey: "sk-own", model: "" });
    await removeIntegration("ai", "openai");
    assert.equal((await textAi())?.provider, "gemini");
    await removeIntegration("ai", "gemini");
    assert.equal((await textAi())?.apiKey, "env-key");
    assert.equal(await db.config.count(), 0);
  });

  it("removing a key that is not in use changes nothing else", async () => {
    await saveIntegration("ai", "gemini", { apiKey: "gemini-key", model: "" });
    await saveIntegration("ai", "openai", { apiKey: "sk-own", model: "" });
    await removeIntegration("ai", "gemini");
    assert.equal((await textAi())?.provider, "openai");
    assert.equal(await imageAi(), null);
  });

  it("a key that can no longer be decrypted falls back to the server key", async () => {
    process.env.ANTHROPIC_API_KEY = "env-key";
    await saveIntegration("ai", "openai", { apiKey: "sk-own", model: "" });
    await db.config.update({ where: { key: "integration.ai.openai" }, data: { value: JSON.stringify({ apiKey: "broken", model: "" }) } });
    assert.equal((await textAi())?.apiKey, "env-key");
  });
});
