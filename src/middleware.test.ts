import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NextRequest } from "next/server";

import { middleware } from "./middleware";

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
