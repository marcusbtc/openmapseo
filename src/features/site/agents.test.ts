import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { describe, it } from "node:test";

import { connectionSnippets } from "@/features/account-api/snippets";
import { LOCALES } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { AGENT_ASKS, AGENTS, AGENTS_IN_HERO, agentSetup, cursorInstallLink, installFileAddress, mcpAddress } from "./agents";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { ACCOUNT_ACTIONS } = await import("@/features/account-api/tools");

const URL_BASE = "https://maps.example.com";
const ADDRESS = `${URL_BASE}/api/account/mcp`;

describe("the agents the site names", () => {
  it("shows four in the hero and leaves out the clients with no way to add a remote server", () => {
    assert.deepEqual(AGENTS_IN_HERO.map((agent) => agent.name), ["Claude Code", "Cursor", "ChatGPT", "Grok"]);
    assert.deepEqual(AGENTS.map((agent) => agent.name).slice(4), ["Codex", "Gemini CLI", "Perplexity", "Manus", "OpenClaw", "Hermes"]);
    assert.equal(new Set(AGENTS.map((agent) => agent.id)).size, AGENTS.length);
  });

  it("gives every agent the same address the app shows in Connections", () => {
    assert.equal(mcpAddress(URL_BASE), ADDRESS);
    assert.equal(mcpAddress(URL_BASE), connectionSnippets(URL_BASE, "oms_x").mcpUrl);
    for (const agent of AGENTS) assert.ok(agentSetup(agent.id, ADDRESS).code.includes(ADDRESS), agent.id);
  });

  it("writes the command each terminal client documents", () => {
    assert.equal(agentSetup("claude-code", ADDRESS).code, `claude mcp add --transport http openmapseo ${ADDRESS}`);
    assert.equal(agentSetup("codex", ADDRESS).code, `codex mcp add openmapseo --url ${ADDRESS}\ncodex mcp login openmapseo`);
    assert.equal(agentSetup("gemini-cli", ADDRESS).code, `gemini mcp add --scope user --transport http openmapseo ${ADDRESS}`);
    assert.equal(agentSetup("openclaw", ADDRESS).code, `openclaw mcp add openmapseo --url ${ADDRESS} --transport streamable-http --auth oauth\nopenclaw mcp login openmapseo`);
    assert.equal(agentSetup("hermes", ADDRESS).code, `hermes mcp add openmapseo --url ${ADDRESS} --auth oauth\nhermes mcp login openmapseo`);
  });

  it("gives Cursor a config file that parses and an install link with the same server", () => {
    assert.deepEqual(JSON.parse(agentSetup("cursor", ADDRESS).code), { mcpServers: { openmapseo: { url: ADDRESS } } });
    const link = new URL(cursorInstallLink(ADDRESS));
    assert.equal(link.protocol, "cursor:");
    assert.equal(link.searchParams.get("name"), "openmapseo");
    assert.deepEqual(JSON.parse(Buffer.from(link.searchParams.get("config") ?? "", "base64").toString()), { url: ADDRESS });
  });

  it("has every step written in each language", () => {
    for (const locale of LOCALES) {
      const t = translator(locale, "site.home.agents");
      for (const agent of AGENTS) {
        const steps = agentSetup(agent.id, ADDRESS).steps;
        assert.ok(steps.length >= 2, agent.id);
        for (const step of steps) assert.doesNotMatch(t(`steps.${step}`), /^site\./, `${locale} ${step}`);
      }
      const file = installFileAddress(URL_BASE);
      const prompt = t("prompt", { file, url: ADDRESS });
      assert.equal(file, `${URL_BASE}/openmapseo.md`);
      assert.ok(prompt.includes(file) && prompt.includes(ADDRESS), locale);
    }
  });

  it("shows example requests only for tools the account really has", () => {
    const names = new Set(ACCOUNT_ACTIONS.map((action) => action.name));
    for (const ask of AGENT_ASKS) for (const tool of ask.tools) assert.ok(names.has(tool), tool);
  });

  it("credits the icon source", () => {
    assert.match(readFileSync(join(process.cwd(), "THIRD_PARTY.md"), "utf8"), /lobehub\/lobe-icons/);
  });
});
