import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { ACCOUNT_ACTIONS, actionForRoute, inputJsonSchema } = await import("@/features/account-api/tools");
const { WEBHOOK_EVENTS } = await import("@/features/webhooks/events");
const { SIGNATURE_HEADER, signatureHeader, verifySignature } = await import("@/features/webhooks/signature");
const { translator } = await import("@/platform/i18n/translator");
const { LOCALES } = await import("@/platform/i18n/locale");
const { SAMPLE_EVENTS, sampleBody, samplePayload, sampleWords } = await import("./samples");
const { restExamples } = await import("./rest-examples");
const { nodeVerifyCode, zapierVerifyCode } = await import("./snippets");
const { N8N_TEMPLATES, SECRET_PLACEHOLDER, isN8nTemplate, n8nTemplate } = await import("./n8n-templates");
const { SKILL_FOLDER, installText, skillText, skillZip, toolNamesIn } = await import("./agent-skill");
const { automationDocValues } = await import("./doc-values");
const n8nRoute = await import("../../app/integrations/n8n/[file]/route");
const skillRoute = await import("../../app/integrations/agent-skill.zip/route");
const installRoute = await import("../../app/openmapseo.md/route");
const { agentSetup, installFileAddress, mcpAddress } = await import("@/features/site/agents");
const { siteServes } = await import("@/features/site/site-server");
const { regularPrice } = await import("@/features/gbp/prices");
const { discounted } = await import("@/features/billing/discount");

const ORIGIN = "https://openmapseo.example";
const SECRET = "whsec_test_secret_value";
const TOOL_NAMES = new Set(ACCOUNT_ACTIONS.map((action) => action.name));
const INPUT_FIELDS = new Set(ACCOUNT_ACTIONS.flatMap((action) => Object.keys((inputJsonSchema(action) as { properties?: object }).properties ?? {})));
const ERROR_CODES = (() => {
  const docs = readFileSync(new URL("../../../docs/account-api.md", import.meta.url), "utf8");
  const section = docs.slice(docs.indexOf("## Errors"), docs.indexOf("## App only"));
  return new Set([...section.matchAll(/`([a-z_]+)`/g)].map((match) => match[1]!));
})();

function snakeTokens(text: string): string[] {
  return [...new Set([...text.matchAll(/(?<![\w.$/-])([a-z]+(?:_[a-z0-9]+)+)(?![\w/-])/g)].map((match) => match[1]!))];
}

function known(token: string): boolean {
  return TOOL_NAMES.has(token) || INPUT_FIELDS.has(token) || ERROR_CODES.has(token);
}

function automationBody(locale: string): string {
  return translator(locale, "site.docs")("automation.body", automationDocValues(locale, ORIGIN));
}

function sign(body: string, at = Math.floor(Date.now() / 1000)) {
  return signatureHeader(SECRET, at, body);
}

describe("webhook sample payloads", () => {
  it("cover every event plus test, in every language, with the delivery body shape", () => {
    assert.deepEqual([...SAMPLE_EVENTS], [...WEBHOOK_EVENTS, "test"]);
    for (const locale of LOCALES) {
      for (const event of SAMPLE_EVENTS) {
        const body = JSON.parse(sampleBody(event, locale, ORIGIN)) as { id: string; event: string; createdAt: string; data: Record<string, unknown> };
        assert.deepEqual(Object.keys(body), ["id", "event", "createdAt", "data"], event);
        assert.deepEqual(Object.keys(body.data), ["title", "lines", "link", "profileId", "data"], event);
        assert.equal(body.event, event);
        assert.ok(typeof body.data.title === "string" && body.data.title.length > 5, event);
        assert.ok(Array.isArray(body.data.lines), event);
      }
    }
  });

  it("write the titles in the page language", () => {
    for (const event of SAMPLE_EVENTS) {
      const titles = LOCALES.map((locale) => (JSON.parse(sampleBody(event, locale, ORIGIN)) as { data: { title: string } }).data.title);
      assert.equal(new Set(titles).size, LOCALES.length, `${event}: ${titles.join(" | ")}`);
    }
  });

  it("carry the machine fields each event really sends", () => {
    const data = (event: (typeof SAMPLE_EVENTS)[number]) => (JSON.parse(sampleBody(event, "en", ORIGIN)) as { data: { data: Record<string, unknown>; link: string | null } }).data;
    assert.deepEqual(Object.keys((data("review.new").data.detail as object) ?? {}), ["author", "rating", "text", "date", "answered"]);
    assert.equal(data("review.new").data.kind, "avaliacao_nova");
    assert.equal(data("rank.changed").data.kind, "posicao");
    assert.equal(data("profile.changed").data.kind, "ficha");
    assert.equal(data("balance.low").data.kind, "campaign_balance");
    assert.equal(data("post.failed").data.kind, "post_failed");
    assert.deepEqual(Object.keys(data("run.finished").data), ["campaignId", "slotAt", "summary"]);
    assert.equal(data("run.finished").link, `${ORIGIN}/app/campaigns`);
    assert.equal(data("review.new").link, `${ORIGIN}/app/alerts`);
  });

  it("re-serialize to the exact signed bytes, which the n8n template relies on", () => {
    for (const event of SAMPLE_EVENTS) {
      const body = sampleBody(event, "pt-BR", ORIGIN);
      assert.equal(JSON.stringify(JSON.parse(body)), body, event);
    }
  });
});

describe("signature snippets", () => {
  const body = sampleBody("review.new", "en", ORIGIN);

  it("the Zapier code accepts a real signature and refuses a wrong or old one", () => {
    const run = (signature: string, secret = SECRET) => {
      const scope: { output?: { valid: boolean; event?: string } } = {};
      new Function("require", "inputData", "scope", `let output; ${zapierVerifyCode()}; scope.output = output;`)(createRequire(import.meta.url), { body, signature, secret }, scope);
      return scope.output!;
    };
    assert.equal(run(sign(body)).valid, true);
    assert.equal(run(sign(body)).event, "review.new");
    assert.equal(run(sign(body), "whsec_other").valid, false);
    assert.equal(run(sign(body, Math.floor(Date.now() / 1000) - 600)).valid, false);
    assert.equal(run("").valid, false);
  });

  it("the Node code agrees with the server's own check", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "oms-verify-"));
    const file = path.join(folder, "verify.mjs");
    writeFileSync(file, nodeVerifyCode());
    const { verify } = (await import(pathToFileURL(file).href)) as { verify: (secret: string, header: string, raw: string, now?: number) => boolean };
    const now = Math.floor(Date.now() / 1000);
    const header = sign(body, now);
    assert.equal(verify(SECRET, header, body, now), true);
    assert.equal(verifySignature(SECRET, header, body, now), true);
    assert.equal(verify(SECRET, header, `${body} `, now), false);
    assert.equal(verify(SECRET, header, body, now + 301), false);
  });
});

describe("REST examples on the automation page", () => {
  it("call real actions with accepted fields and show answers their output schema accepts", () => {
    for (const locale of LOCALES) {
      for (const example of restExamples(sampleWords(locale))) {
        const route = actionForRoute(example.method, example.path.split("/").filter(Boolean));
        assert.ok(route, example.action);
        assert.equal(route.action.name, example.action);
        const fields = Object.keys((inputJsonSchema(route.action) as { properties?: object }).properties ?? {});
        for (const field of Object.keys({ ...example.query, ...example.body })) assert.ok(fields.includes(field), `${example.action}.${field}`);
        const parsed = route.action.output.safeParse(example.response);
        assert.ok(parsed.success, `${example.action}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
        assert.deepEqual(Object.keys(parsed.data as object).sort(), Object.keys(example.response).sort(), example.action);
      }
    }
  });
});

describe("automation docs page", () => {
  it("fills every value in the three languages and shows every event", () => {
    for (const locale of LOCALES) {
      const body = automationBody(locale);
      assert.doesNotMatch(body, /(?<!\$)\{[a-zA-Z]+\}/, locale);
      for (const event of SAMPLE_EVENTS) {
        assert.ok(body.includes(`### ${event}`), `${locale} ${event}`);
        assert.ok(body.includes(samplePayload(event, locale, ORIGIN)), `${locale} ${event} payload`);
      }
      for (const file of N8N_TEMPLATES) assert.ok(body.includes(`${ORIGIN}/integrations/n8n/${file}`), `${locale} ${file}`);
      assert.ok(body.includes(`${ORIGIN}/api/account/v1`), locale);
      assert.ok(body.includes(SIGNATURE_HEADER), locale);
      assert.ok(body.includes("HMAC-SHA256"), locale);
    }
  });

  it("names only actions, fields and error codes that exist", () => {
    for (const locale of LOCALES) {
      const docs = translator(locale, "site.docs");
      for (const text of [automationBody(locale), docs("mcp.body")]) {
        const prose = text.replace(/```[\s\S]*?```/g, "");
        const unknown = snakeTokens(prose).filter((token) => !known(token));
        assert.deepEqual(unknown, [], locale);
      }
    }
  });

  it("links the agent skill from the MCP page in every language", () => {
    for (const locale of LOCALES) {
      const body = translator(locale, "site.docs")("mcp.body");
      assert.ok(body.includes("](/integrations/agent-skill.zip)"), locale);
      assert.ok(body.includes("](/docs/automation)"), locale);
    }
  });
});

type Workflow = ReturnType<typeof n8nTemplate>;

describe("n8n templates", () => {
  const templates = N8N_TEMPLATES.map((file) => [file, JSON.parse(JSON.stringify(n8nTemplate(file, ORIGIN))) as Workflow] as const);

  it("have the keys n8n imports: name, nodes, connections and settings", () => {
    for (const [file, workflow] of templates) {
      assert.ok(workflow.name.startsWith("Open Map SEO: "), file);
      assert.ok(Array.isArray(workflow.nodes) && workflow.nodes.length >= 3, file);
      assert.equal(typeof workflow.connections, "object", file);
      assert.equal(workflow.settings.executionOrder, "v1", file);
      assert.equal(workflow.active, false, file);
      const names = workflow.nodes.map((node) => node.name);
      assert.equal(new Set(names).size, names.length, `${file}: node names repeat`);
      assert.equal(new Set(workflow.nodes.map((node) => node.id)).size, names.length, `${file}: node ids repeat`);
      for (const node of workflow.nodes) {
        assert.match(node.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/, node.name);
        assert.match(node.type, /^n8n-nodes-base\.[a-zA-Z]+$/, node.name);
        assert.equal(typeof node.typeVersion, "number", node.name);
        assert.ok(Array.isArray(node.position) && node.position.length === 2 && node.position.every(Number.isFinite), node.name);
        assert.equal(typeof node.parameters, "object", node.name);
      }
      const reached = new Set<string>();
      for (const [from, { main }] of Object.entries(workflow.connections)) {
        assert.ok(names.includes(from), `${file}: ${from}`);
        for (const output of main) for (const link of output) {
          assert.ok(names.includes(link.node), `${file}: ${link.node}`);
          assert.equal(link.type, "main");
          reached.add(link.node);
        }
      }
      const triggers = workflow.nodes.filter((node) => /\.(webhook|scheduleTrigger)$/.test(node.type));
      assert.equal(triggers.length, 1, file);
      for (const node of workflow.nodes) if (node !== triggers[0]) assert.ok(reached.has(node.name), `${file}: ${node.name} is not connected`);
    }
  });

  it("call real API routes with the key credential", () => {
    for (const [file, workflow] of templates) {
      const requests = workflow.nodes.filter((node) => node.type === "n8n-nodes-base.httpRequest");
      assert.ok(requests.length >= 1, file);
      for (const node of requests) {
        const url = new URL(String(node.parameters.url));
        assert.equal(url.origin, ORIGIN, node.name);
        assert.ok(url.pathname.startsWith("/api/account/v1/"), node.name);
        const route = actionForRoute(node.parameters.method as "GET" | "POST", url.pathname.slice("/api/account/v1/".length).split("/"));
        assert.ok(route, `${file}: ${node.name}`);
        const fields = Object.keys((inputJsonSchema(route.action) as { properties?: object }).properties ?? {});
        for (const field of url.searchParams.keys()) assert.ok(fields.includes(field), `${route.action.name}.${field}`);
        assert.equal(node.parameters.genericAuthType, "httpHeaderAuth");
        assert.ok(node.credentials?.httpHeaderAuth, node.name);
      }
    }
  });

  it("check the signature the way the server signs", () => {
    for (const [file, workflow] of templates) {
      const crypto = workflow.nodes.find((node) => node.type === "n8n-nodes-base.crypto");
      const webhook = workflow.nodes.find((node) => node.type === "n8n-nodes-base.webhook");
      if (!webhook) continue;
      assert.ok(crypto, file);
      assert.equal(webhook.parameters.httpMethod, "POST");
      assert.equal(crypto.parameters.action, "hmac");
      assert.equal(crypto.parameters.type, "SHA256");
      assert.equal(crypto.parameters.encoding, "hex");
      assert.equal(crypto.parameters.secret, SECRET_PLACEHOLDER);
      assert.ok(String(crypto.parameters.value).includes(`$json.headers["${SIGNATURE_HEADER.toLowerCase()}"]`));
      const raw = sampleBody("balance.low", "en", ORIGIN);
      const header = sign(raw);
      const [timestamp, given] = header.split(",").map((part) => part.split("=")[1]!);
      const expected = createHmac("sha256", SECRET).update(`${timestamp}.${JSON.stringify(JSON.parse(raw))}`).digest("hex");
      assert.equal(expected, given);
    }
  });

  it("are served as JSON at /integrations/n8n and 404 for anything else", async () => {
    for (const file of N8N_TEMPLATES) {
      const answer = await n8nRoute.GET(new Request(`${ORIGIN}/integrations/n8n/${file}`), { params: Promise.resolve({ file }) });
      assert.equal(answer.status, 200);
      assert.match(answer.headers.get("content-type") ?? "", /^application\/json/);
      const parsed = (await answer.json()) as Workflow;
      assert.ok(Array.isArray(parsed.nodes) && typeof parsed.connections === "object");
    }
    assert.equal(isN8nTemplate("../secrets.json"), false);
    const missing = await n8nRoute.GET(new Request(`${ORIGIN}/integrations/n8n/x.json`), { params: Promise.resolve({ file: "x.json" }) });
    assert.equal(missing.status, 404);
  });
});

describe("agent skill", () => {
  it("names only tools, fields and error codes that exist, and the key tools by name", () => {
    const text = skillText(ORIGIN);
    assert.doesNotMatch(text, /\{\{ORIGIN\}\}/);
    assert.ok(text.includes(`${ORIGIN}/api/account/mcp`));
    const tokens = toolNamesIn(text);
    assert.deepEqual(tokens.filter((token) => !known(token)), []);
    const tools = tokens.filter((token) => TOOL_NAMES.has(token));
    assert.ok(tools.length >= 25, String(tools.length));
    for (const name of ["get_account", "get_credits", "draft_review_replies_bulk", "approve_review_replies_bulk", "create_campaign", "build_report", "publish_google_post"]) assert.ok(tools.includes(name), name);
    assert.match(text, /^---\nname: openmapseo\ndescription: .+\n---\n/);
  });

  it("is a zip with SKILL.md that unzip accepts, served as application/zip", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "oms-skill-"));
    const file = path.join(folder, "skill.zip");
    writeFileSync(file, skillZip(ORIGIN));
    const listing = execFileSync("unzip", ["-t", file], { encoding: "utf8" });
    assert.match(listing, /No errors detected/);
    assert.ok(listing.includes(`${SKILL_FOLDER}/SKILL.md`));
    assert.equal(execFileSync("unzip", ["-p", file, `${SKILL_FOLDER}/SKILL.md`], { encoding: "utf8" }), skillText(ORIGIN));
    const answer = skillRoute.GET();
    assert.equal(answer.headers.get("content-type"), "application/zip");
    assert.match(answer.headers.get("content-disposition") ?? "", /attachment; filename="openmapseo-agent-skill\.zip"/);
  });
});

describe("install file", () => {
  const text = installText(ORIGIN);

  it("is served inline as plain Markdown at the address the site copies, and stays out of the public site", async () => {
    const answer = installRoute.GET();
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(answer.headers.get("content-disposition"), null);
    assert.match(await answer.text(), /^# Open Map SEO\n/);
    const { pathname } = new URL(installFileAddress(ORIGIN));
    assert.equal(pathname, "/openmapseo.md");
    assert.equal(siteServes(pathname), false);
  });

  it("holds the whole skill, so the rules have one source", () => {
    for (const line of skillText(ORIGIN).replace(/^---\n[\s\S]*?\n---\n/, "").split("\n")) assert.ok(text.includes(line), line);
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    assert.deepEqual(headings, ["Connect", "Connect each app", "After you connect", "Rules", "Recipes", "Webhooks"]);
  });

  it("gives each app the same server and the same command as the home page", () => {
    const url = mcpAddress(ORIGIN);
    const steps = (name: string) => text.split(`\n### ${name}`)[1]?.split(/\n##/)[0] ?? "";
    for (const name of ["ChatGPT", "Claude (", "Claude Code", "Gemini app", "Gemini CLI", "Antigravity", "Cursor", "Codex", "Any other app"]) assert.ok(steps(name).includes(url), name);
    for (const [id, name] of [["claude-code", "Claude Code"], ["gemini-cli", "Gemini CLI"], ["cursor", "Cursor"], ["codex", "Codex"]] as const) {
      for (const line of agentSetup(id, url).code.split("\n")) assert.ok(steps(name).includes(line), `${name}: ${line}`);
    }
  });

  it("quotes the example grid at the price that is charged", () => {
    const [, pins, full, reduced, percent] = text.match(/(\d+) pins are (\d+) credits, or (\d+) with (\d+)% off/)!.map(Number);
    const regular = regularPrice("gradePonto", pins);
    assert.equal(full, regular);
    assert.equal(reduced, discounted(regular, { percent: percent!, until: "2027-01-01" }));
  });

  it("names only tools, fields and error codes that exist, and holds no key", () => {
    assert.deepEqual(toolNamesIn(text).filter((token) => !known(token)), []);
    assert.doesNotMatch(text, /\{\{|oms_[A-Za-z0-9]|whsec_|sk_live|client_secret/);
  });
});
