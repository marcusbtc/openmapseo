import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canonicalAddress } from "./canonical-host";

const ORIGIN = "https://mapa.example";
const visit = (values: Partial<Parameters<typeof canonicalAddress>[0]> = {}) => canonicalAddress({ origin: ORIGIN, method: "GET", host: "mapa.example", visitor: null, path: "/pt/features/grid", search: "?a=1", ...values });

describe("one address for the site", () => {
  it("sends the www host to the canonical host and keeps the path and the query", () => {
    assert.equal(visit({ host: "www.mapa.example" }), "https://mapa.example/pt/features/grid?a=1");
    assert.equal(visit({ host: "WWW.mapa.example", path: "/", search: "" }), "https://mapa.example/");
  });

  it("sends a visitor on http to https", () => {
    assert.equal(visit({ visitor: '{"scheme":"http"}' }), "https://mapa.example/pt/features/grid?a=1");
  });

  it("leaves the canonical address alone, so nothing loops", () => {
    assert.equal(visit(), null);
    assert.equal(visit({ visitor: '{"scheme":"https"}' }), null);
    assert.equal(visit({ visitor: "not json" }), null);
  });

  it("leaves other hosts, writes and local development alone", () => {
    assert.equal(visit({ host: "10.0.0.4:3000" }), null);
    assert.equal(visit({ host: null }), null);
    assert.equal(visit({ host: "www.other.example" }), null);
    assert.equal(visit({ host: "www.mapa.example", method: "POST" }), null);
    assert.equal(visit({ origin: "http://localhost:3000", host: "www.localhost:3000" }), null);
  });

  it("never leaves the site for a path that looks like another host", () => {
    assert.equal(visit({ host: "www.mapa.example", path: "//evil.example/x", search: "" }), "https://mapa.example//evil.example/x");
  });
});
