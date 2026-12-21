import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";

import { postText } from "./articles";
import { splitLanguage } from "./locale-route";
import { publicRoutes } from "./public";
import { featureReading, pageName, postReading, readingLink } from "./reading";
import { SLUGS, related } from "./resources";
import { POSTS } from "./slugs";

const ROUTES = new Set([...publicRoutes(), "/signup"]);
const linksOf = (body: string) => [...body.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]);

describe("internal links between features, guides and the calculator", () => {
  it("gives every feature at least two related features and none to itself", () => {
    for (const slug of SLUGS) {
      const others: readonly string[] = related(slug);
      assert.ok(others.length >= 2 && others.length <= 4, `${slug} has ${others.length}`);
      assert.equal(others.includes(slug), false, slug);
      assert.equal(new Set(others).size, others.length, slug);
    }
  });

  it("points features and guides only at pages that exist and can be named", () => {
    for (const route of [...SLUGS.flatMap(featureReading), ...POSTS.flatMap(postReading)]) {
      assert.ok(ROUTES.has(route), route);
      for (const locale of LOCALES) assert.ok(pageName(route, locale), `${locale} ${route}`);
    }
  });

  it("links every guide from at least one feature and from another guide", () => {
    for (const slug of POSTS) {
      const route = `/blog/${slug}`;
      assert.ok(SLUGS.some((feature) => featureReading(feature).includes(route)), `no feature links ${route}`);
      assert.ok(POSTS.some((other) => other !== slug && postReading(other).includes(route)), `no guide links ${route}`);
      assert.equal(postReading(slug).includes(route), false, `${route} links itself`);
    }
  });

  it("names the kind of page behind each link, except when it would repeat the title", () => {
    assert.deepEqual(readingLink("/blog/approve-the-reply", "pt-BR"), { href: "/pt/blog/approve-the-reply", kind: "Guia", title: postText("approve-the-reply", "pt-BR").title });
    assert.equal(readingLink("/tools/review-goal", "es")?.kind, "Herramienta gratis");
    assert.equal(readingLink("/features/grid", "en")?.kind, pageName("/features/grid", "en"));
    assert.equal(readingLink("/pricing", "en")?.kind, null);
    assert.equal(readingLink("/nowhere", "en"), null);
  });

  it("links the calculator from the review features", () => {
    for (const slug of ["reviews", "review-inbox"] as const) assert.ok(featureReading(slug).includes("/tools/review-goal"), slug);
  });

  it("keeps each internal link inside a guide in the reader's language and on a real page", () => {
    for (const locale of LOCALES) {
      for (const slug of POSTS) {
        const links = linksOf(postText(slug, locale).body);
        const internal = links.filter((link) => link.startsWith("/"));
        assert.ok(internal.length >= 2, `${locale} ${slug} has ${internal.length} internal links`);
        for (const link of internal) {
          const separated = splitLanguage(link);
          assert.equal(separated?.locale ?? "en", locale, `${locale} ${slug} ${link}`);
          assert.ok(ROUTES.has(separated?.rest ?? link), `${locale} ${slug} ${link}`);
        }
        for (const link of links.filter((item) => !item.startsWith("/"))) assert.match(link, /^https:\/\/(support|developers)\.google\.com\//, `${locale} ${slug} ${link}`);
      }
    }
  });

  it("writes each guide long enough to answer the search, with the same sections in every language", () => {
    for (const slug of POSTS) {
      const sections = LOCALES.map((locale) => (postText(slug, locale).body.match(/^## /gm) ?? []).length);
      assert.equal(new Set(sections).size, 1, `${slug}: ${sections.join(", ")}`);
      for (const locale of LOCALES) {
        const words = postText(slug, locale).body.split(/\s+/).length;
        assert.ok(words >= 600, `${locale} ${slug} has ${words} words`);
      }
    }
  });
});
