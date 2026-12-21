import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { handleMcpMessages } = await import("./mcp");
const { ACCOUNT_SCOPES } = await import("./scopes");
const { ACCOUNT_TOOL_COUNT } = await import("./tool-count");

type Key = Parameters<typeof handleMcpMessages>[0]["key"];

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const QUOTED_COUNT = /(\d{2,4})\+?\s+(?:MCP\s+)?(?:tools|actions|ferramentas|ações|herramientas|acciones)\b/giu;

function quotedCounts(text: string): number[] {
  return [...text.matchAll(QUOTED_COUNT)].map((match) => Number(match[1]));
}

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

async function listedTools(scopes: readonly string[]): Promise<number> {
  const key = { id: "tool-count", accountId: "account", name: "tool count", prefix: "oms_count", hash: "hash", scopes: [...scopes], createdById: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null } as unknown as Key;
  const [reply] = await handleMcpMessages({ accountId: "account", key, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/list" }]);
  return (reply as { result: { tools: unknown[] } }).result.tools.length;
}

describe("the tool count the site quotes", () => {
  it("equals the tools an MCP client lists with a key that has every scope", async () => {
    const listed = await listedTools(ACCOUNT_SCOPES);
    assert.equal(listed, ACCOUNT_TOOL_COUNT, `Set ACCOUNT_TOOL_COUNT in src/features/account-api/tool-count.ts to ${listed}.`);
  });

  it("finds a count written next to tools in English, Portuguese and Spanish", () => {
    assert.deepEqual(quotedCounts("Connect 210 tools. Mais de 200+ ferramentas. 199 herramientas MCP, 87 MCP actions."), [210, 200, 199, 87]);
    assert.deepEqual(quotedCounts("{count} tools, 3 tools, tools 217"), []);
  });

  it("is the only tool count written in the messages and the site", () => {
    const files = [...["en", "pt-BR", "es"].map((locale) => path.join(ROOT, "messages", `${locale}.json`)), ...filesUnder(path.join(ROOT, "site", "src"))];
    const wrong = files.flatMap((file) =>
      quotedCounts(readFileSync(file, "utf8"))
        .filter((count) => count !== ACCOUNT_TOOL_COUNT)
        .map((count) => `${path.relative(ROOT, file)} says ${count}`),
    );
    assert.deepEqual(wrong, [], `Quote ACCOUNT_TOOL_COUNT (${ACCOUNT_TOOL_COUNT}) instead of a fixed number.`);
  });
});
