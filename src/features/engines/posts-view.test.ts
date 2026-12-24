import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PostCard, type CardTexts } from "@/features/posts/post-card";
import { analyzePosts, POSTS_ON_SCREEN, safeUrl, type PostView } from "./analyses";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const NOW = new Date("2026-11-30T00:00:00Z");
const TEXTS: CardTexts = { noImage: "No image", imageBroken: "Image unavailable", imageAlt: "Image from {date}", open: "View on Google" };
const card = (p: Partial<PostView> & { texto: string }, data: string | null = "Apr 16, 2024") =>
  renderToStaticMarkup(createElement(PostCard, { p, data, texts: TEXTS }));

describe("posts on screen: image, text, date, button and link", () => {
  it("anonymized real response: each post brings image and link, newest to oldest", () => {
    const r = analyzePosts(fx("posts-get-real").tasks[0].result[0], NOW);
    assert.equal(r.ultimas.length, 4);
    assert.deepEqual(
      r.ultimas.map((u) => u.data),
      ["2024-04-16", "2023-11-24", "2023-11-21", "2023-07-13"],
    );
    for (const u of r.ultimas) {
      assert.equal(u.imagem, "https://example.com/image.jpg");
      assert.equal(u.link, "https://example.com/");
      assert.equal(u.cta, "none");
      assert.equal(u.ctaUrl, null);
    }
  });

  it("a button with an address comes along; up to 10 posts and the full text", () => {
    const raw = fx("posts").tasks[0].result[0];
    const long = "a".repeat(1400);
    raw.items[0].post_text = long;
    const r = analyzePosts(raw, NOW);
    assert.equal(r.ultimas.length, Math.min(POSTS_ON_SCREEN, raw.items.length));
    const withButton = r.ultimas.find((u) => u.cta === "Learn more");
    assert.equal(withButton?.ctaUrl, "https://example.com/");
    assert.ok(r.ultimas.some((u) => u.texto === long));
  });

  it("the history keeps every dated post, with or without photo and button", () => {
    const item = (day: string, extra: object = {}) => ({ type: "google_business_post", post_text: "x", timestamp: `${day} 09:00:00 +00:00`, ...extra });
    const items = Array.from({ length: 14 }, (_, n) => item(`2026-11-${String(n + 1).padStart(2, "0")}`));
    const r = analyzePosts({ items: [...items, item("2026-11-20", { images_url: "https://example.com/i.jpg", links: [{ title: "Book", url: "https://example.com" }] }), { type: "google_business_post", post_text: "no date" }] }, NOW);
    assert.equal(r.history.length, 15);
    assert.deepEqual(r.history.at(-1), { day: "2026-11-20", image: true, button: true });
    assert.deepEqual(r.history[0], { day: "2026-11-01", image: false, button: false });
  });

  it("addresses that are not http(s) do not become src or href", () => {
    for (const bad of ["javascript:alert(1)", "data:image/png;base64,AAAA", "  ", "not a url", 42, null]) assert.equal(safeUrl(bad), null);
    const r = analyzePosts(
      { items: [{ type: "google_business_post", post_text: "x", timestamp: "2026-11-01 00:00:00 +00:00", images_url: "javascript:alert(1)", url: "data:text/html,x", links: [{ title: "Book", url: "javascript:x" }] }] },
      NOW,
    );
    assert.deepEqual(r.ultimas[0], { data: "2026-11-01", texto: "x", cta: "Book", ctaUrl: null, imagem: null, link: null });
  });

  it("card: lazy image with alt, button and link that open outside", () => {
    const html = card({ data: "2024-04-16", texto: "Hello", cta: "Learn more", ctaUrl: "https://example.com/a", imagem: "https://example.com/i.jpg", link: "https://example.com/p" });
    assert.match(html, /<img[^>]+src="https:\/\/example.com\/i.jpg"/);
    assert.match(html, /loading="lazy"/);
    assert.match(html, /alt="Image from Apr 16, 2024"/);
    assert.match(html, /<time dateTime="2024-04-16">Apr 16, 2024<\/time>/);
    assert.match(html, /<a class="cx-post-cta" href="https:\/\/example.com\/a" target="_blank" rel="noopener noreferrer nofollow">Learn more<\/a>/);
    assert.match(html, /href="https:\/\/example.com\/p"[^>]*>View on Google</);
  });

  it("a card without a date does not show an empty <time>", () => {
    assert.doesNotMatch(card({ texto: "x" }, null), /<time/);
  });

  it("a card without an image (or a result saved before this version) shows the notice, without <img>", () => {
    const html = card({ data: "2024-04-16", texto: "Old saved", cta: "none" });
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /role="img" aria-label="No image"/);
    assert.doesNotMatch(html, /cx-post-cta|cx-post-actions/, "sem botão e sem link, nada de rótulo vazio");
  });
});
