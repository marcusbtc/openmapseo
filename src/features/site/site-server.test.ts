import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { SITE_HEADER } from "./site-rewrite";
import { SLUGS } from "./resources";
import { SITE_PAGES, isSiteHome, markForSite, siteOrigin, sitePage, siteServes, siteTarget } from "./site-server";

const PAGES_DIR = fileURLToPath(new URL("../../../site/src/pages/", import.meta.url));

function astroPages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return astroPages(path);
    return entry.name.endsWith(".astro") ? [relative(PAGES_DIR, path)] : [];
  });
}

function pageFile(pattern: string): string {
  const segments = pattern.split("/").filter(Boolean).map((part) => (part.startsWith(":") ? `[${part.slice(1)}]` : part));
  return join("[...lang]", ...segments, "index.astro");
}

async function withServer(handler: Parameters<typeof createServer>[1], run: (origin: string) => Promise<void>) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

function withSitePort<T>(port: string | undefined, run: () => T): T {
  const saved = process.env.SITE_PORT;
  if (port === undefined) delete process.env.SITE_PORT;
  else process.env.SITE_PORT = port;
  try {
    return run();
  } finally {
    if (saved === undefined) delete process.env.SITE_PORT;
    else process.env.SITE_PORT = saved;
  }
}

describe("site server", () => {
  it("is off until a port is configured", () => {
    assert.equal(siteOrigin(undefined), null);
    assert.equal(siteOrigin(""), null);
  });

  it("listens only on the loopback address", () => {
    assert.equal(siteOrigin("4321"), "http://127.0.0.1:4321");
    assert.equal(siteOrigin(" 4321 "), "http://127.0.0.1:4321");
  });

  it("rejects values that are not a port", () => {
    for (const value of ["0", "65536", "abc", "43.21", "http://example.com", "-1"]) assert.equal(siteOrigin(value), null, value);
  });

  it("serves the listed pages in every language and its own assets, and nothing else", () => {
    for (const path of ["/", "/pt", "/es", "/_astro/site.css", "/features", "/pt/features", "/es/features/grid", "/pricing", "/pt/pricing", "/tools/review-goal", "/pt/tools/review-goal"]) assert.equal(siteServes(path), true, path);
    for (const path of ["/app", "/login", "/api/site", "/demo", "/tools", "/pt/tools/unknown", "/site-page", "/ptx"]) assert.equal(siteServes(path), false, path);
  });

  it("serves every feature page and leaves an unknown feature to the app's not-found page", () => {
    for (const slug of SLUGS) assert.equal(siteServes(`/features/${slug}`), true, slug);
    for (const path of ["/features/nope", "/es/features/whatsapp", "/features/grid/extra", "/features/"]) assert.equal(siteServes(path), false, path);
  });

  it("serves only the docs and posts that exist, so an unknown slug keeps the app's not found page", () => {
    for (const path of ["/docs", "/docs/mcp", "/pt/docs/self-host", "/blog", "/es/blog/pick-a-category", "/privacy", "/pt/terms"]) assert.equal(siteServes(path), true, path);
    for (const path of ["/docs/whatsapp", "/docs/unknown", "/pt/blog/unknown", "/blog/pick-a-category/extra", "/privacy/x"]) assert.equal(siteServes(path), false, path);
  });

  it("matches one path segment for each named part of a listed page", () => {
    const pages = ["/", "/features", "/features/:slug"];
    for (const path of ["/features", "/features/anything", "/pt/features/grid", "/es/features"]) assert.equal(siteServes(path, pages), true, path);
    for (const path of ["/features/grid/extra", "/features/", "/pricing"]) assert.equal(siteServes(path, pages), false, path);
  });

  it("has an Astro page for every listed page and lists every Astro page", () => {
    assert.deepEqual(astroPages(PAGES_DIR).sort(), SITE_PAGES.map(pageFile).sort());
  });

  it("marks a request for the site only when the site runs, and drops the app router headers", () => {
    const request = () => new Headers({ rsc: "1", "next-router-state-tree": "x", "next-router-prefetch": "1", accept: "text/html" });
    const marked = request();
    withSitePort("4321", () => markForSite(marked, "/pt", "?ref=mail", false));
    assert.equal(marked.get(SITE_HEADER), "/pt?ref=mail");
    for (const name of ["rsc", "next-router-state-tree", "next-router-prefetch"]) assert.equal(marked.get(name), null, name);
    assert.equal(marked.get("accept"), "text/html");

    const app = request();
    withSitePort("4321", () => markForSite(app, "/app", "", false));
    assert.equal(app.get(SITE_HEADER), null);
    assert.equal(app.get("rsc"), "1");

    const off = request();
    withSitePort(undefined, () => markForSite(off, "/", "", false));
    assert.equal(off.get(SITE_HEADER), null);
  });

  it("leaves the pricing page to the app for a signed-in visitor, who sees the checkout there", () => {
    const visitor = (path: string, signedIn: boolean) => {
      const headers = new Headers();
      withSitePort("4321", () => markForSite(headers, path, "", signedIn));
      return headers.get(SITE_HEADER);
    };
    assert.equal(visitor("/pricing", false), "/pricing");
    assert.equal(visitor("/es/pricing", false), "/es/pricing");
    assert.equal(visitor("/pricing", true), null);
    assert.equal(visitor("/pt/pricing", true), null);
    assert.equal(visitor("/features/grid", true), "/features/grid");
    assert.equal(visitor("/", true), "/");
  });

  it("reads the mark back only for a path the site serves on this host", () => {
    assert.deepEqual(siteTarget("/es?x=1"), { path: "/es", search: "?x=1" });
    assert.deepEqual(siteTarget("/_astro/a.css"), { path: "/_astro/a.css", search: "" });
    assert.deepEqual(siteTarget("/pt/features/grid"), { path: "/pt/features/grid", search: "" });
    for (const marker of [null, "", "//evil.example/", "https://evil.example/", "/app", "/features/nope"]) assert.equal(siteTarget(marker), null, String(marker));
    assert.equal(isSiteHome({ path: "/pt", search: "" }), true);
    assert.equal(isSiteHome({ path: "/_astro/a.css", search: "" }), false);
  });

  it("relays the page body and status and never lets a page be cached", async () => {
    await withServer(
      (request, response) => {
        response.writeHead(request.url === "/pt?x=1" ? 200 : 404, { "content-type": "text/html; charset=utf-8", "set-cookie": "leak=1" });
        response.end(`<h1>${request.url}</h1>`);
      },
      async (origin) => {
        const page = await sitePage(origin, { path: "/pt", search: "?x=1" });
        assert.equal(page.status, 200);
        assert.equal(await page.text(), "<h1>/pt?x=1</h1>");
        assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
        assert.match(page.headers.get("cache-control") ?? "", /no-store/);
        assert.equal(page.headers.get("set-cookie"), null);
        assert.equal((await sitePage(origin, { path: "/nope", search: "" })).status, 404);
      },
    );
  });

  it("waits for the site to come back instead of failing the page", async () => {
    let origin = "";
    await withServer((_request, response) => response.end("before"), async (first) => {
      origin = first;
    });
    const page = sitePage(origin, { path: "/pt", search: "" }, 5_000);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const server = createServer((_request, response) => response.end("back"));
    await new Promise<void>((resolve) => server.listen(Number(new URL(origin).port), "127.0.0.1", resolve));
    try {
      const answer = await page;
      assert.equal(answer.status, 200);
      assert.equal(await answer.text(), "back");
    } finally {
      server.close();
    }
  });

  it("answers 503 and asks for a retry when the site stays down", async (t) => {
    t.mock.method(console, "error", () => {});
    let origin = "";
    await withServer((_request, response) => response.end(), async (first) => {
      origin = first;
    });
    const page = await sitePage(origin, { path: "/", search: "" }, 0);
    assert.equal(page.status, 503);
    assert.equal(page.headers.get("retry-after"), "5");
    assert.match(page.headers.get("cache-control") ?? "", /no-store/);
  });

  it("keeps the long cache the site gives its hashed assets", async () => {
    await withServer(
      (_request, response) => {
        response.writeHead(200, { "content-type": "text/css", "cache-control": "public, max-age=31536000, immutable" });
        response.end("a{}");
      },
      async (origin) => {
        const asset = await sitePage(origin, { path: "/_astro/a.css", search: "" });
        assert.equal(asset.headers.get("cache-control"), "public, max-age=31536000, immutable");
        assert.equal(asset.headers.get("content-type"), "text/css");
      },
    );
  });
});
