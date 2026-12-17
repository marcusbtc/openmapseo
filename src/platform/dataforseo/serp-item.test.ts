import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isSearchRedirect, resultHost } from "./serp-item";

describe("search result host", () => {
  it("reads the domain or the URL of a plain result", () => {
    assert.equal(resultHost({ domain: "www.tripadvisor.com.br", url: "https://www.tripadvisor.com.br/x" }), "tripadvisor.com.br");
    assert.equal(resultHost({ url: "https://www.facebook.com/padaria" }), "facebook.com");
    assert.equal(resultHost({ domain: "google.com", url: "https://www.google.com/maps/place/x" }), "google.com");
  });

  it("reads the breadcrumb when the URL is a search redirect", () => {
    const url = "https://google.com/goto?url=CAESmQEBxCJF&gsessionid=abc";
    assert.equal(isSearchRedirect(url), true);
    assert.equal(resultHost({ domain: "google.com", url, breadcrumb: "https://www.tripadvisor.com.br › Restaurant_Review-g303631..." }), "tripadvisor.com.br");
    assert.equal(resultHost({ domain: "google.com", url, breadcrumb: "Mais de 110 marcações · há 2 anos" }), null);
    assert.equal(resultHost({ domain: "google.com", url }), null);
  });

  it("does not take other URLs for redirects", () => {
    assert.equal(isSearchRedirect("https://example.com/goto?url=x"), false);
    assert.equal(isSearchRedirect("not a url"), false);
  });
});
