import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NextRequest } from "next/server";

import { SITE_HEADER } from "@/features/site/site-rewrite";

import { middleware } from "./middleware";

const FORWARDED = `x-middleware-request-${SITE_HEADER}`;

function visit(path: string, headers: Record<string, string> = {}) {
  return middleware(new NextRequest(new URL(path, "http://localhost:3000"), { headers }));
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

describe("middleware routing to the public site", () => {
  it("hands the pages the site serves to the site, in every language, without naming an internal route", () => {
    withSitePort("4321", () => {
      for (const [path, marked] of [["/", "/"], ["/pt", "/pt"], ["/es?utm=a", "/es?utm=a"], ["/_astro/site.css", "/_astro/site.css"]]) {
        const response = visit(path);
        assert.equal(response.headers.get(FORWARDED), marked, path);
        const rewrite = response.headers.get("x-middleware-rewrite");
        if (rewrite) assert.doesNotMatch(rewrite, /site-page|127\.0\.0\.1/, path);
      }
    });
  });

  it("leaves pages the site does not serve yet to the Next routes", () => {
    withSitePort("4321", () => {
      for (const path of ["/demo", "/pt/demo", "/app", "/login"]) assert.equal(visit(path).headers.get(FORWARDED), null, path);
    });
  });

  it("serves pricing from the site to signed-out visitors and from Next to signed-in ones", () => {
    withSitePort("4321", () => {
      assert.equal(visit("/pricing").headers.get(FORWARDED), "/pricing");
      assert.equal(visit("/pricing", { cookie: "openmapseo.session_token=abc" }).headers.get(FORWARDED), null);
      assert.equal(visit("/pt/features/grid", { cookie: "openmapseo.session_token=abc" }).headers.get(FORWARDED), "/pt/features/grid");
    });
  });

  it("serves every page from Next when the site is not running", () => {
    withSitePort(undefined, () => {
      for (const path of ["/", "/pt", "/_astro/site.css"]) assert.equal(visit(path).headers.get(FORWARDED), null, path);
    });
  });

  it("ignores a mark the visitor sends", () => {
    withSitePort("4321", () => {
      assert.equal(visit("/demo", { [SITE_HEADER]: "/" }).headers.get(FORWARDED), null);
      assert.equal(visit("/site-page", { [SITE_HEADER]: "/" }).headers.get(FORWARDED), null);
    });
  });
});

describe("middleware redirects to the canonical address", () => {
  const saved = { site: process.env.NEXT_PUBLIC_SITE_URL };
  const at = (url: string, headers: Record<string, string>, method = "GET") => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://maps.example";
    try {
      return middleware(new NextRequest(url, { method, headers }));
    } finally {
      if (saved.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = saved.site;
    }
  };

  it("sends www and plain http to the https address with the same path and query", () => {
    const www = at("https://www.maps.example/pt/blog?a=1", { host: "www.maps.example" });
    assert.equal(www.status, 308);
    assert.equal(www.headers.get("location"), "https://maps.example/pt/blog?a=1");
    const http = at("http://maps.example/features", { host: "maps.example", "cf-visitor": '{"scheme":"http"}' });
    assert.equal(http.status, 308);
    assert.equal(http.headers.get("location"), "https://maps.example/features");
  });

  it("leaves the canonical address, the API and form posts alone", () => {
    assert.equal(at("https://maps.example/", { host: "maps.example", "cf-visitor": '{"scheme":"https"}' }).headers.get("location"), null);
    assert.equal(at("https://www.maps.example/api/health", { host: "www.maps.example" }).headers.get("location"), null);
    assert.equal(at("https://www.maps.example/login", { host: "www.maps.example" }, "POST").headers.get("location"), null);
  });
});
