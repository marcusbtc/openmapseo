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
const { SIGNATURE_HEADER, signatureHeader, verifySignature } = await import("@/features/webhooks/signature");
const { nodeVerifyCode, zapierVerifyCode } = await import("./snippets");
const { N8N_TEMPLATES, SECRET_PLACEHOLDER, isN8nTemplate, n8nTemplate } = await import("./n8n-templates");
const { SKILL_FOLDER, installText, skillText, skillZip, toolNamesIn } = await import("./agent-skill");
const n8nRoute = await import("../../app/integrations/n8n/[file]/route");
const skillRoute = await import("../../app/integrations/agent-skill.zip/route");
const installRoute = await import("../../app/openmapseo.md/route");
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

function known(token: string): boolean {
  return TOOL_NAMES.has(token) || INPUT_FIELDS.has(token) || ERROR_CODES.has(token);
}

function deliveryBody(event: string): string {
  return JSON.stringify({ id: "evt_1", event, createdAt: "2026-12-01T12:00:00.000Z", data: { title: "Café São João", lines: ["\"quoted\" 4.5"], link: null, profileId: "p1", data: {} } });
}

function sign(body: string, at = Math.floor(Date.now() / 1000)) {
  return signatureHeader(SECRET, at, body);
}

describe("signature snippets", () => {
  const body = deliveryBody("review.new");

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
      const raw = deliveryBody("balance.low");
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

  it("is served inline as plain Markdown at /openmapseo.md", async () => {
    const answer = installRoute.GET();
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(answer.headers.get("content-disposition"), null);
    assert.match(await answer.text(), /^# Open Map SEO\n/);
  });

  it("holds the whole skill, so the rules have one source", () => {
    for (const line of skillText(ORIGIN).replace(/^---\n[\s\S]*?\n---\n/, "").split("\n")) assert.ok(text.includes(line), line);
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    assert.deepEqual(headings, ["Connect", "Connect each app", "After you connect", "Rules", "Recipes", "Webhooks"]);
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
