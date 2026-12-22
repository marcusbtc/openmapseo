import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";
import { LOCALES } from "@/platform/i18n/locale";

import { SECURITY_HEADERS, VIDEO_CACHE_HEADERS } from "./headers";
import { SLUGS } from "./resources";
import {
  VIDEO_FINGERPRINT,
  VIDEO_IDS,
  VIDEO_SECONDS,
  featureVideo,
  isoDuration,
  versioned,
  videoFile,
  videoObject,
  videoPoster,
  videoPublicFiles,
} from "./videos";

const CATALOGS = { en, "pt-BR": pt, es } as const;

const MAX_POSTER_BYTES = 120_000;

function onDisk(file: string): URL {
  return new URL(`../../../public${file}`, import.meta.url);
}

function source(file: string): string {
  return readFileSync(new URL(file, import.meta.url), "utf8");
}

describe("site videos", () => {
  it("places the demo on the home page and one video on four feature pages", () => {
    assert.match(source("../../../site/src/components/Home.astro"), /<SiteVideo id="demo" locale=\{locale\} \/>/);
    assert.match(source("../../../site/src/components/Feature.astro"), /<SiteVideo id=\{video\} /);
    const placed = SLUGS.filter((slug) => featureVideo(slug));
    assert.deepEqual([...placed].sort(), ["grid", "health", "leads", "reviews"]);
    assert.deepEqual(["demo", ...placed.map((slug) => featureVideo(slug))].sort(), [...VIDEO_IDS].sort());
  });

  it("ships the file and the poster of every placement in the three languages", () => {
    for (const id of VIDEO_IDS) {
      for (const locale of LOCALES) {
        const file = videoFile(id, locale);
        const poster = videoPoster(id, locale);
        assert.ok(existsSync(onDisk(file)), file);
        assert.ok(existsSync(onDisk(poster)), poster);
        assert.ok(statSync(onDisk(file)).size > 100_000, file);
        assert.ok(statSync(onDisk(poster)).size < MAX_POSTER_BYTES, poster);
        const head = readFileSync(onDisk(file)).subarray(0, 4096);
        assert.ok(head.includes("moov"), `${file} is not faststart`);
        assert.deepEqual([...readFileSync(onDisk(poster)).subarray(0, 2)], [0xff, 0xd8], poster);
      }
    }
    assert.equal(videoPublicFiles().length, VIDEO_IDS.length * LOCALES.length * 2);
  });

  it("changes the address of the files when one of them is replaced", () => {
    const hash = createHash("sha256");
    for (const file of videoPublicFiles()) {
      hash.update(file.slice("/videos/".length));
      hash.update(readFileSync(onDisk(file)));
    }
    assert.equal(VIDEO_FINGERPRINT, hash.digest("hex").slice(0, 12), "update VIDEO_FINGERPRINT in videos.ts");
    assert.equal(versioned("/videos/demo-en.mp4"), `/videos/demo-en.mp4?v=${VIDEO_FINGERPRINT}`);
  });

  it("has a name and a one-sentence caption for every video in the three languages", () => {
    for (const locale of LOCALES) {
      const videos = CATALOGS[locale].site.videos;
      assert.deepEqual(Object.keys(videos).sort(), [...VIDEO_IDS].sort(), locale);
      for (const id of VIDEO_IDS) {
        const { name, caption } = videos[id];
        assert.ok(name.length > 10, `${locale} ${id}`);
        assert.match(caption, /^[^.!?]+\.$/, caption);
        assert.match(name, new RegExp(`\\b${Math.round(VIDEO_SECONDS[id])}\\b`), name);
        assert.doesNotMatch(`${name} ${caption}`, /guarante|garant|#1|first place|primeiro lugar|primer lugar|—|–/i, caption);
      }
      assert.equal(typeof CATALOGS[locale].site.home.videoTitle, "string", locale);
    }
  });

  it("is a native player that does not download or play before the visitor asks", () => {
    const player = source("../../../site/src/components/SiteVideo.astro");
    for (const attribute of ["controls", "muted", "playsinline", 'preload="none"', "poster=", "width=", "height=", "aria-label="]) {
      assert.ok(player.includes(attribute), attribute);
    }
    assert.doesNotMatch(player, /autoplay|iframe/i);
    assert.match(player, /<figcaption>/);
  });

  it("describes each video as a VideoObject with absolute addresses", () => {
    assert.equal(isoDuration(75), "PT1M15S");
    assert.equal(isoDuration(22), "PT22S");
    assert.equal(isoDuration(60), "PT1M");
    assert.equal(isoDuration(23.5), "PT24S");
    const data = videoObject("grid", "pt-BR", { name: "name", description: "description" });
    assert.equal(data["@type"], "VideoObject");
    assert.equal(data.uploadDate, "2026-12-17");
    assert.equal(data.duration, "PT22S");
    assert.match(data.contentUrl, /^https?:\/\/[^/]+\/videos\/grid-pt-BR\.mp4$/);
    assert.match(data.thumbnailUrl, /^https?:\/\/[^/]+\/videos\/grid-pt-BR\.jpg$/);
  });

  it("lets the browser play same-origin media and keep the files for a year", () => {
    const policy = SECURITY_HEADERS.find((header) => header.key === "Content-Security-Policy")?.value ?? "";
    assert.doesNotMatch(policy, /media-src|default-src/);
    assert.match(VIDEO_CACHE_HEADERS[0].value, /max-age=31536000/);
    assert.match(source("../../../next.config.ts"), /source: "\/videos\/:path\*", headers: \[\.\.\.VIDEO_CACHE_HEADERS\]/);
  });
});
