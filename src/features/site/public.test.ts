import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import * as rotaRobots from "@/app/robots";
import * as rotaSitemap from "@/app/sitemap";

import { LOCALES } from "@/platform/i18n/locale";

import { ogTitleFor } from "./og-title";
import { PUBLIC_COSTS, canonico, ogImagePath, pageOpenGraph, publicCredits, organization, publicOrigin, publicRoutes } from "./public";
import { DOCS, POSTS, POST_UPDATED_AT } from "./slugs";

const FORBIDDEN = /trustpilot|whatsmeow|US\$\s*9\b|US\$\s*49\b|\d+%/;

function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(leaves);
  return [];
}

describe("public pages", () => {
  it("lists the seven approved prices and no other", () => {
    assert.deepEqual(PUBLIC_COSTS.map((row) => publicCredits(row.id)), [2, 5, 5, 2, 1, 2, 4]);
  });

  it("has docs, blog and landing text in the three languages", () => {
    for (const catalogo of [en, pt, es]) {
      for (const slug of DOCS) assert.equal(typeof catalogo.site.docs[slug].body, "string");
      for (const slug of POSTS) assert.equal(typeof catalogo.blog.posts[slug].body, "string");
      assert.equal(typeof catalogo.site.landing.title, "string");
      assert.doesNotMatch(leaves(catalogo.site).concat(leaves(catalogo.blog)).join("\n"), FORBIDDEN);
    }
  });

  it("does not show Cloud on the payment page", () => {
    const source = readFileSync(new URL("../../app/(site)/pricing/page.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(source, /aria-label="Cloud"/);
    assert.doesNotMatch(source, /US\$ 9/);
  });

  it("points the sitemap to routes that exist in the map", () => {
    const routes = publicRoutes();
    assert.ok(routes.includes("/pricing"));
    assert.ok(routes.includes("/docs/getting-started"));
    assert.ok(routes.includes("/blog/approve-the-reply"));
    assert.ok(routes.includes("/"));
    assert.equal(routes.includes("/google-business-profile"), false);
    assert.equal(routes.includes("/library"), false);
  });

  it("does not repeat a route in the sitemap", () => {
    const routes = publicRoutes();
    assert.deepEqual(routes, [...new Set(routes)]);
  });
});

function withEnv(values: { NEXT_PUBLIC_SITE_URL?: string; APP_URL?: string }, body: () => void) {
  const before = { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL, APP_URL: process.env.APP_URL };
  try {
    for (const name of ["NEXT_PUBLIC_SITE_URL", "APP_URL"] as const) {
      if (values[name] === undefined) delete process.env[name];
      else process.env[name] = values[name];
    }
    body();
  } finally {
    for (const name of ["NEXT_PUBLIC_SITE_URL", "APP_URL"] as const) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
  }
}

describe("sitemap and robots domain", () => {
  it("uses APP_URL when NEXT_PUBLIC_SITE_URL is missing", () => {
    withEnv({ APP_URL: "https://mapa.example/" }, () => {
      const urls = rotaSitemap.default().map((item) => item.url);
      assert.equal(urls.length, publicRoutes().length * 3);
      for (const url of urls) assert.ok(url.startsWith("https://mapa.example/"), url);
      assert.ok(urls.includes("https://mapa.example/pricing"));
      assert.ok(urls.includes("https://mapa.example/pt/pricing"));
      assert.ok(urls.includes("https://mapa.example/es"));
      const prices = rotaSitemap.default().find((item) => item.url === "https://mapa.example/es/pricing");
      assert.deepEqual(prices?.alternates?.languages, {
        en: "https://mapa.example/pricing",
        "pt-BR": "https://mapa.example/pt/pricing",
        es: "https://mapa.example/es/pricing",
        "x-default": "https://mapa.example/pricing",
      });
      assert.equal(rotaRobots.default().sitemap, "https://mapa.example/sitemap.xml");
    });
  });

  it("prefers NEXT_PUBLIC_SITE_URL when both exist", () => {
    withEnv({ NEXT_PUBLIC_SITE_URL: "https://site.example", APP_URL: "https://mapa.example" }, () => {
      assert.equal(publicOrigin(), "https://site.example");
    });
  });

  it("falls back to localhost only when neither works", () => {
    withEnv({ APP_URL: "mapa.example" }, () => assert.equal(publicOrigin(), "http://localhost:3000"));
    withEnv({}, () => assert.equal(publicOrigin(), "http://localhost:3000"));
  });

  it("reads the environment on each request, not at build", () => {
    assert.equal(rotaSitemap.dynamic, "force-dynamic");
    assert.equal(rotaRobots.dynamic, "force-dynamic");
  });
});

describe("lastModified do sitemap", () => {
  it("dates only the posts, with the recorded date, and leaves the rest without the field", () => {
    for (const item of rotaSitemap.default()) {
      const route = new URL(item.url).pathname.replace(/^\/(pt|es)(?=\/|$)/, "") || "/";
      const slug = POSTS.find((post) => route === `/blog/${post}`);
      if (slug) assert.equal(item.lastModified, POST_UPDATED_AT[slug]);
      else assert.equal("lastModified" in item, false, `${route} ganhou data sem fonte`);
    }
  });

  it("keeps real dates in the sitemap format", () => {
    for (const data of Object.values(POST_UPDATED_AT)) {
      assert.match(data, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(new Date(data).toISOString().slice(0, 10), data);
    }
  });
});

describe("canonical and image of the public pages", () => {
  const SITE = new URL("../../app/(site)/", import.meta.url);

  function pageOf(route: string): { arquivo: URL; template: string } {
    const exact = new URL(`.${route === "/" ? "" : route}/page.tsx`, SITE);
    if (existsSync(exact)) return { arquivo: exact, template: route };
    const parent = route.slice(0, route.lastIndexOf("/"));
    const dinamica = readdirSync(new URL(`.${parent}/`, SITE)).find((name) => name.startsWith("["));
    assert.ok(dinamica, `sem página para ${route}`);
    return { arquivo: new URL(`.${parent}/${dinamica}/page.tsx`, SITE), template: `${parent}/\${${dinamica.slice(1, -1)}}` };
  }

  it("every public route declares a canonical with its own path", () => {
    for (const route of publicRoutes()) {
      const { arquivo, template } = pageOf(route);
      const source = readFileSync(arquivo, "utf8");
      assert.match(source, /alternates: \{ canonical: /, `${route} sem canonical`);
      const paths = [...source.matchAll(/localizedCanonical\(["`]([^"`]+)["`], await getLocale\(\)\)/g)].map((finding) => finding[1]);
      assert.ok(paths.length > 0, `${route} não usa localizedCanonical()`);
      const languages = [...source.matchAll(/languagesOf\(["`]([^"`]+)["`]\)/g)].map((finding) => finding[1]);
      assert.ok(languages.length > 0, `${route} sem hreflang`);
      for (const path of languages) assert.equal(path, template, `${route} aponta o hreflang para outro caminho`);
      for (const path of paths) assert.equal(path, template, `${route} aponta o canonical para outro caminho`);
    }
  });

  it("every public route sets Open Graph through pageOpenGraph with its own path", () => {
    for (const route of publicRoutes()) {
      const { arquivo, template } = pageOf(route);
      const source = readFileSync(arquivo, "utf8");
      const paths = [...source.matchAll(/pageOpenGraph\(["`]([^"`]+)["`], await getLocale\(\)/g)].map((finding) => finding[1]);
      assert.deepEqual(paths, [template], `${route} sem pageOpenGraph`);
      assert.equal(existsSync(new URL("./opengraph-image.tsx", arquivo)), false, `${route} still has a file-based image`);
    }
  });

  it("sign-in and sign-up point og:image at the page language", () => {
    for (const route of ["/login", "/signup"]) {
      const page = new URL(`../../app${route}/`, import.meta.url);
      assert.equal(existsSync(new URL("./opengraph-image.tsx", page)), false, `${route} still has a file-based image shared by every language`);
      assert.match(readFileSync(new URL("./page.tsx", page), "utf8"), new RegExp(`pageOpenGraph\\("${route}", await getLocale\\(\\)`), `${route} sets no per-language Open Graph`);
      for (const locale of LOCALES) assert.ok(ogTitleFor(route, locale), `${route} ${locale}`);
      assert.notEqual(ogTitleFor(route, "pt-BR"), ogTitleFor(route, "en"));
      assert.equal(ogImagePath(route, "es"), `/og/es${route}`);
    }
  });

  it("every public route has an Open Graph title in each language", () => {
    for (const route of publicRoutes()) {
      for (const locale of LOCALES) assert.ok(ogTitleFor(route, locale), `${route} ${locale}`);
    }
    assert.equal(ogTitleFor("/features/nope", "en"), null);
    assert.equal(ogTitleFor("/app", "en"), null);
    assert.notEqual(ogTitleFor("/pricing", "pt-BR"), ogTitleFor("/pricing", "en"));
  });

  it("points og:image at the page language and declares og:locale", () => {
    withEnv({ APP_URL: "https://mapa.example" }, () => {
      const pt = pageOpenGraph("/pricing", "pt-BR", { title: "Preços" });
      assert.equal(pt.locale, "pt_BR");
      assert.deepEqual(pt.alternateLocale, ["en_US", "es_ES"]);
      assert.equal(pt.url, "https://mapa.example/pt/pricing");
      assert.equal(pt.images[0].url, "https://mapa.example/og/pt-BR/pricing");
      assert.equal(pageOpenGraph("/", "es", { title: "x" }).images[0].url, "https://mapa.example/og/es");
      assert.equal(pageOpenGraph("/", "en", { title: "x" }).locale, "en_US");
    });
    assert.equal(ogImagePath("/docs/mcp", "en"), "/og/en/docs/mcp");
  });

  it("builds the absolute canonical from publicOrigin", () => {
    withEnv({ APP_URL: "https://mapa.example/" }, () => {
      assert.equal(canonico("/"), "https://mapa.example/");
      assert.equal(canonico("/blog/pick-a-category"), "https://mapa.example/blog/pick-a-category");
    });
  });
});

describe("JSON-LD da home", () => {
  it("describes the organization with absolute addresses and nothing beyond what the page shows", () => {
    withEnv({ APP_URL: "https://mapa.example" }, () => {
      assert.deepEqual(organization(), {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "Open Map SEO",
        url: "https://mapa.example/",
        logo: "https://mapa.example/icon.svg",
      });
    });
  });

  it("goes on the home page and the icon exists", () => {
    const source = readFileSync(new URL("../../app/(site)/page.tsx", import.meta.url), "utf8");
    assert.match(source, /JSON\.stringify\(organization\(\)\)/);
    assert.ok(existsSync(new URL("../../app/icon.svg", import.meta.url)));
  });
});
