import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const settings = { config: { findUnique: async () => null } };
Object.assign(globalThis, { __db: settings });
process.env.APP_URL = "https://maps.example";

const { ACCOUNT_ACTIONS } = await import("@/features/account-api/tools");
const { handleMcpMessages } = await import("@/features/account-api/mcp");
const { ACCOUNT_SCOPES } = await import("@/platform/auth/agents/account-scopes");
const { widgetHtml } = await import("./document");
const { WIDGETS, widgetUri } = await import("./widgets");

type Json = Record<string, unknown>;
type Context = Parameters<typeof handleMcpMessages>[0];
type Tool = { name: string; _meta?: { ui: { resourceUri: string } } };
type Resource = { uri: string; mimeType: string; text: string; _meta: { ui: { csp?: { resourceDomains: string[] } } } };

const MIME_TYPE = "text/html;profile=mcp-app";
const context = {
  accountId: "widget-account",
  key: { id: "widget-key", accountId: "widget-account", scopes: [...ACCOUNT_SCOPES], createdById: null },
  locked: false,
} as unknown as Context;

async function reply(method: string, params?: Json): Promise<{ result?: Json; error?: { code: number; message: string } }> {
  const [answer] = await handleMcpMessages(context, [{ jsonrpc: "2.0", id: 1, method, params }]);
  return answer as { result?: Json; error?: { code: number; message: string } };
}

const read = async (uri: string) => ((await reply("resources/read", { uri })).result!.contents as Resource[])[0]!;

describe("widget registry", () => {
  it("links only tools that exist, each to one widget", () => {
    const linked = WIDGETS.flatMap((widget) => widget.tools);
    const known = new Set(ACCOUNT_ACTIONS.map((action) => action.name));
    assert.deepEqual(linked.filter((tool) => !known.has(tool)), []);
    assert.equal(new Set(linked).size, linked.length);
  });

  it("names the card of a tool in tools/list and leaves every other tool alone", async () => {
    const tools = (await reply("tools/list")).result!.tools as Tool[];
    const named = Object.fromEntries(tools.filter((tool) => tool._meta).map((tool) => [tool.name, tool._meta!.ui.resourceUri]));
    assert.deepEqual(named, Object.fromEntries(ACCOUNT_ACTIONS.flatMap(({ name }) => WIDGETS.filter((widget) => widget.tools.includes(name)).map((widget) => [name, widgetUri(widget)]))));
    assert.equal(named.get_grid, "ui://openmapseo/rank-map.html");
  });
});

describe("widget resources over MCP", () => {
  it("accepts the protocol versions that clients with an initialize step send", async () => {
    for (const protocolVersion of ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]) assert.equal((await reply("initialize", { protocolVersion })).result!.protocolVersion, protocolVersion);
    const newer = (await reply("initialize", { protocolVersion: "2099-01-01" })).result!;
    assert.equal(newer.protocolVersion, "2025-11-25");
    assert.deepEqual(newer.capabilities, { tools: { listChanged: false }, resources: { listChanged: false } });
  });

  it("lists and serves one self-contained page per widget", async () => {
    const resources = (await reply("resources/list")).result!.resources as Resource[];
    assert.deepEqual(resources.map((resource) => resource.uri), WIDGETS.map(widgetUri));
    for (const { uri } of resources) {
      const page = await read(uri);
      assert.equal(page.uri, uri);
      assert.equal(page.mimeType, MIME_TYPE);
      assert.match(page.text, /^<!doctype html>/);
      assert.doesNotMatch(page.text, /https?:\/\/|<link|<script src|<iframe|@import|url\(/, uri);
    }
    assert.deepEqual((await reply("resources/templates/list")).result, { resourceTemplates: [] });
  });

  it("asks for outside images only on the post preview", async () => {
    for (const widget of WIDGETS) {
      const { csp } = (await read(widgetUri(widget)))._meta.ui;
      if (widget.name === "post") assert.deepEqual(csp!.resourceDomains, ["https://maps.example", "https://lh3.googleusercontent.com"]);
      else assert.equal(csp, undefined, widget.name);
    }
  });

  it("answers an unknown card with the resource error", async () => {
    assert.deepEqual((await reply("resources/read", { uri: "ui://openmapseo/other.html" })).error, { code: -32002, message: "Resource not found: ui://openmapseo/other.html" });
  });
});

describe("widget pages", () => {
  it("never write a value as HTML", () => {
    for (const widget of WIDGETS) assert.doesNotMatch(widgetHtml(widget), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|\beval\(|new Function/, widget.name);
  });

  it("carry a text in the three languages for every key a view says", () => {
    for (const widget of WIDGETS) {
      const html = widgetHtml(widget);
      const { texts } = JSON.parse(/id="config">([\s\S]*?)<\/script>/.exec(html)![1]!) as { texts: Record<string, Record<string, string>> };
      assert.deepEqual(Object.keys(texts).sort(), ["en", "es", "pt-BR"]);
      const said = [...html.matchAll(/say\("([^"]+)"/g)].map((match) => match[1]!);
      const always = new Set(widget.name === "reviews" ? [] : ["outOfFive"]);
      for (const [locale, own] of Object.entries(texts)) assert.deepEqual(said.filter((key) => !own[key] && !always.has(key)), [], `${widget.name} ${locale}`);
    }
  });
});
