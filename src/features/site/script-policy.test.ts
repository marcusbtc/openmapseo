import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { NextRequest } from "next/server";

import { middleware, config } from "@/middleware";

import { BASE_POLICY } from "./headers";
import { scriptPolicy } from "./script-policy";

const POLICY = "content-security-policy";
const SRC = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_TAG = /<(?:script|Script)(?=[\s>])[^>]*>|createElement\(\s*(?:"script"|Script)[^)]*\)/g;
const DATA_TYPE = /type(?:=|: ?)"application\/(?:ld\+json|json)"/;

const CARDS_OF_OTHER_PROGRAMS = "features/mcp-widgets/";
const LOADS_AN_ALLOWED_ADDRESS = "features/pre-analysis/google-maps.ts";

function withSettings<T>(settings: Record<string, string>, run: () => T): T {
  const names = ["GOOGLE_MAPS_BROWSER_KEY", "SCRIPT_HOSTS", "SCRIPT_POLICY", "NODE_ENV"];
  const saved = names.map((name) => [name, process.env[name]] as const);
  for (const name of names) delete process.env[name];
  Object.assign(process.env, settings);
  try {
    return run();
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

const visit = (address: string, headers: Record<string, string> = {}) => middleware(new NextRequest(new URL(address, "http://localhost:3000"), { headers }));
const scriptsOf = (policy: string) => policy.split("; ").find((part) => part.startsWith("script-src ")) ?? "";
const nonceOf = (policy: string | null) => policy?.match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1] ?? "";

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : sourceFiles(file);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

function inlineScriptsWithoutNonce(source: string): string[] {
  return (source.match(SCRIPT_TAG) ?? []).filter((tag) => !DATA_TYPE.test(tag) && !/\bnonce\b/.test(tag));
}

describe("the scripts that a page may run", () => {
  it("lists the app and one new nonce for each request, and nothing that opens the page to other scripts", () => {
    withSettings({}, () => {
      const policy = visit("/app").headers.get(POLICY) ?? "";
      assert.ok(policy.startsWith(BASE_POLICY));
      assert.match(scriptsOf(policy), /^script-src 'self' 'nonce-[A-Za-z0-9+/]{22}=='/);
      assert.doesNotMatch(policy, /unsafe|\*|https:/);
      assert.notEqual(nonceOf(policy), nonceOf(visit("/app").headers.get(POLICY)));
    });
  });

  it("comes with every kind of page and tells the page the same nonce", () => {
    for (const address of ["/", "/pt/login", "/app/grid?business=1", "/oauth/consent", "/report/token", "/grid/token", "/panel/token", "/invite/token", "/setup", "/unknown"]) {
      const { headers } = visit(address, { [POLICY]: "script-src 'nonce-chosen'", "content-security-policy-report-only": "script-src 'nonce-chosen'" });
      const nonce = nonceOf(headers.get(POLICY));
      assert.ok(nonce, address);
      if (headers.get("location")) continue;
      assert.equal(nonceOf(headers.get(`x-middleware-request-${POLICY}`)), nonce, address);
      assert.equal(headers.get(`x-middleware-request-${POLICY}-report-only`), null, address);
    }
  });

  it("also covers an app address with a dot", () => {
    assert.ok(config.matcher.includes("/app/:path*"));
  });

  it("adds Google Maps only when the install has a key for it", () => {
    assert.doesNotMatch(withSettings({}, () => scriptPolicy().page), /googleapis/);
    assert.match(withSettings({ GOOGLE_MAPS_BROWSER_KEY: "key" }, () => scriptPolicy().page), /script-src [^;]*https:\/\/maps\.googleapis\.com https:\/\/maps\.gstatic\.com/);
  });

  it("adds the addresses that the owner lists and leaves out everything that is not an address", () => {
    const policy = withSettings({ SCRIPT_HOSTS: "https://static.example.com, https://*.example.org/a.js 'unsafe-inline' * data: https://x.example;img-src" }, () => scriptPolicy("n").page);
    assert.equal(scriptsOf(policy).replace(/ 'sha256-[^']+'/g, ""), "script-src 'self' 'nonce-n' https://static.example.com https://*.example.org/a.js");
  });

  it("only reports when the owner asks for it", () => {
    withSettings({ SCRIPT_POLICY: "report-only" }, () => {
      const { headers } = visit("/login");
      assert.equal(headers.get(POLICY), BASE_POLICY);
      assert.equal(nonceOf(headers.get(`${POLICY}-report-only`)), nonceOf(headers.get(`x-middleware-request-${POLICY}`)));
    });
  });
});

describe("the scripts in the code", () => {
  it("recognizes a script without a nonce", () => {
    assert.equal(inlineScriptsWithoutNonce('<script dangerouslySetInnerHTML={{ __html: "run()" }} />').length, 1);
    assert.equal(inlineScriptsWithoutNonce('<Script id="x">run()</Script>').length, 1);
    assert.equal(inlineScriptsWithoutNonce("<script nonce={nonce}>").length, 0);
    assert.equal(inlineScriptsWithoutNonce('<script type="application/ld+json">').length, 0);
  });

  it("carry a nonce, because the browser refuses the ones that do not", () => {
    const found = sourceFiles(SRC).flatMap((file) => {
      const name = path.relative(SRC, file).split(path.sep).join("/");
      if ([CARDS_OF_OTHER_PROGRAMS, LOADS_AN_ALLOWED_ADDRESS].some((start) => name.startsWith(start))) return [];
      return inlineScriptsWithoutNonce(readFileSync(file, "utf8")).map((tag) => `${name}: ${tag}`);
    });
    assert.deepEqual(found, []);
  });
});
