import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { registerHooks } from "node:module";
import { after, before, describe, it } from "node:test";
import zlib from "node:zlib";

import { audit, homeUnread, type AuditResult } from "./analyze";
import { readSite } from "./read-site";
import { refusedPage } from "./refusal";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { AUDIT_AGENT, fetchPage, pageReader } = await import("./fetch-page");

const HOME = `<!doctype html><html><head><title>Fetal clinic</title><meta name="description" content="Fetal ultrasound">
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<h1>Fetal Clinic Goiania</h1><p>Call (62) 3224-5276</p><a href="tel:+556232245276">(62) 3224-5276</a>
<a href="https://maps.google.com/?cid=42">Directions</a><a href="/contact">Contact</a></body></html>`;
const CONTACT = `<!doctype html><html><head><title>Contact</title></head><body><h1>Contact</h1><p>Rua 1, 100, Goiania. (62) 3224-5276</p></body></html>`;
const CHALLENGE = `<!doctype html><html><head><title>Just a moment...</title></head><body><div id="challenge-running"></div></body></html>`;

type Seen = { path: string; agent: string; accept: string; mode: string };
const seen: Seen[] = [];
let server: http.Server;
let origin = "";

function isBot(req: http.IncomingMessage): boolean {
  return String(req.headers["user-agent"] ?? "").includes("OpenMapSEO-Audit");
}

function send(res: http.ServerResponse, status: number, html: string) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

before(async () => {
  server = http.createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    seen.push({ path, agent: String(req.headers["user-agent"] ?? ""), accept: String(req.headers.accept ?? ""), mode: String(req.headers["sec-fetch-mode"] ?? "") });
    if (path.startsWith("/blocked")) return send(res, 403, "<html><head><title>403 Forbidden</title></head><body>Forbidden</body></html>");
    if (path === "/challenge/") return send(res, 503, CHALLENGE);
    if (path === "/limited/") return send(res, 429, "Too many requests");
    if (path === "/missing/") return send(res, 404, "<html><title>Not found</title></html>");
    if (path === "/gzip/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Encoding": "gzip" });
      return res.end(zlib.gzipSync(HOME));
    }
    if (path.startsWith("/bots-out")) {
      if (isBot(req)) return send(res, 403, "Forbidden");
      return send(res, 200, path.endsWith("/contact") ? CONTACT : HOME.replace('href="/contact"', 'href="/bots-out/contact"'));
    }
    return send(res, 404, "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

const network = { allow: (raw: string) => new URL(raw), lookup: undefined };

const PROFILE = { nome: "Fetal Clinic Goiania", telefone: "+55 62 3224-5276", endereco: null, cidade: "Goiania", placeId: null, cid: null };

describe("site audit: sites that refuse automated visits", () => {
  it("retries a refused page as a current Chrome browser before giving up", async () => {
    seen.length = 0;
    const page = await fetchPage(`${origin}/blocked/`, { network });
    assert.equal(page.status, 403);
    assert.equal(page.refused, true);
    assert.equal(seen.length, 2);
    assert.equal(seen[0].agent, AUDIT_AGENT);
    assert.match(seen[1].agent, /Chrome\/\d+/);
    assert.doesNotMatch(seen[1].agent, /OpenMapSEO/);
    assert.match(seen[1].accept, /^text\/html/);
    assert.equal(seen[1].mode, "navigate");
  });

  it("reads a site that only refuses bots, as a browser, and keeps using the browser for inner pages", async () => {
    seen.length = 0;
    const reading = await readSite(`${origin}/bots-out/`, pageReader(network));
    assert.equal(reading.ok, true);
    if (!reading.ok) return;
    assert.equal(reading.initial.status, 200);
    assert.equal(reading.initial.asBrowser, true);
    assert.deepEqual(
      reading.pages.map((p) => new URL(p.url).pathname),
      ["/bots-out/", "/bots-out/contact"],
    );
    assert.equal(seen.filter((s) => s.path === "/bots-out/contact" && s.agent === AUDIT_AGENT).length, 0);
    const result = audit({ site: reading.initial.url, perfil: PROFILE, servicos: [], paginas: reading.pages, velocidade: null, indexadas: null });
    const nap = result.checks.find((c) => c.id === "nap");
    assert.equal(nap?.state, "ok");
    assert.notEqual(result.checks.find((c) => c.id === "map")?.state, "falta");
    assert.deepEqual(result.pages.filter((p) => p.problems.includes("quebrada")), []);
  });

  it("stops without a result when every attempt is refused: 403, 429 or a challenge page", async () => {
    for (const path of ["/blocked/", "/limited/", "/challenge/"]) {
      const reading = await readSite(`${origin}${path}`, pageReader(network));
      assert.deepEqual(reading, { ok: false, reason: "site_bloqueado" }, path);
    }
  });

  it("does not score a home page that answered with an error or did not answer", async () => {
    assert.deepEqual(await readSite(`${origin}/missing/`, pageReader(network)), { ok: false, reason: "sem_leitura" });
    const closed = http.createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    assert.deepEqual(await readSite(`http://127.0.0.1:${port}/`, pageReader(network)), { ok: false, reason: "fora_do_ar" });
  });

  it("drops inner pages that were refused instead of calling them broken", async () => {
    const reading = await readSite("https://clinic.example/", async (address, asBrowser) =>
      address === "https://clinic.example/"
        ? { url: address, status: 200, html: HOME, ms: 100, refused: false, asBrowser }
        : { url: address, status: 429, html: "", ms: 10, refused: true, asBrowser },
    );
    assert.equal(reading.ok, true);
    if (reading.ok) assert.deepEqual(reading.pages.map((p) => p.url), ["https://clinic.example/"]);
  });

  it("decodes compressed pages", async () => {
    const page = await fetchPage(`${origin}/gzip/`, { network });
    assert.equal(page.status, 200);
    assert.match(page.html, /3224-5276/);
  });

  it("tells a challenge from a normal page", () => {
    assert.equal(refusedPage(200, HOME), false);
    assert.equal(refusedPage(200, `${HOME}<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script><div class="g-recaptcha"></div>`), false);
    assert.equal(refusedPage(200, CHALLENGE), true);
    assert.equal(refusedPage(503, CHALLENGE), true);
    assert.equal(refusedPage(503, "<html><title>Maintenance</title></html>"), false);
    assert.equal(refusedPage(403, ""), true);
    assert.equal(refusedPage(429, ""), true);
  });

  it("hides a stored result whose home page was never read", () => {
    const legacy: AuditResult = { site: "https://clinic.example/", score: 41, checks: [], pages: [{ url: "https://clinic.example/", problems: ["quebrada"] }], speed: null, indexed: null, toFix: 4 };
    assert.equal(homeUnread(legacy), true);
    assert.equal(homeUnread({ ...legacy, pages: [{ url: "https://clinic.example/old", problems: ["quebrada"] }] }), false);
  });
});
