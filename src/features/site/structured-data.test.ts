import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";

import { postJsonLd, postText } from "./articles";
import { canonico, localizedCanonical, ogImagePath } from "./public";
import { POSTS, POST_PUBLISHED_AT, POST_UPDATED_AT } from "./slugs";
import { breadcrumbJsonLd, reviewCalculatorJsonLd } from "./structured-data";

describe("structured data", () => {
  it("lists the path from the home page to the page, with an absolute address for each step", () => {
    const data = breadcrumbJsonLd("/features/grid", "pt-BR");
    assert.equal(data?.["@type"], "BreadcrumbList");
    assert.deepEqual(data?.itemListElement.map((step) => step.position), [1, 2, 3]);
    assert.deepEqual(data?.itemListElement.map((step) => step.item), ["/", "/features", "/features/grid"].map((route) => localizedCanonical(route, "pt-BR")));
    assert.deepEqual(data?.itemListElement.map((step) => step.name), ["Início", "Funções", "Grade de posição"]);
  });

  it("skips the step for a section that has no page", () => {
    assert.deepEqual(breadcrumbJsonLd("/tools/review-goal", "en")?.itemListElement.map((step) => step.item), ["/", "/tools/review-goal"].map((route) => localizedCanonical(route, "en")));
  });

  it("gives the home page and unknown pages no path", () => {
    assert.equal(breadcrumbJsonLd("/", "en"), null);
    assert.equal(breadcrumbJsonLd("/features/nope", "en"), null);
  });

  it("describes each guide with its author, dates, image and page", () => {
    for (const locale of LOCALES) {
      for (const slug of POSTS) {
        const data = postJsonLd(slug, locale);
        const url = localizedCanonical(`/blog/${slug}`, locale);
        assert.equal(data.headline, postText(slug, locale).title);
        assert.equal(data.datePublished, POST_PUBLISHED_AT[slug]);
        assert.equal(data.dateModified, POST_UPDATED_AT[slug]);
        assert.ok(data.datePublished <= data.dateModified, slug);
        assert.equal(data.mainEntityOfPage, url);
        assert.equal(data.image, canonico(ogImagePath(`/blog/${slug}`, locale)));
        assert.equal(data.author["@type"], "Organization");
        assert.equal(data.publisher.url, canonico("/"));
      }
    }
  });

  it("marks the calculator as a free web application and claims no rating", () => {
    const data = reviewCalculatorJsonLd("es");
    assert.equal(data["@type"], "WebApplication");
    assert.equal(data.offers.price, "0");
    assert.equal(data.url, localizedCanonical("/tools/review-goal", "es"));
    assert.equal("aggregateRating" in data, false);
  });
});
