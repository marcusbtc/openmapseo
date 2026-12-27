import assert from "node:assert/strict";
import { describe, it } from "node:test";

import sharp from "sharp";

import { PHOTO_INPUT_MAX, preparePostPhoto, bytesType } from "./post-photo";

const image = (w: number, h: number, format: "png" | "jpeg" | "webp" | "gif") =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 40, g: 90, b: 160, alpha: 0.5 } } })
    .toFormat(format)
    .toBuffer();

describe("post photo uploaded in the app", () => {
  it("PNG, JPG and WebP go in; JPG without transparency comes out", async () => {
    for (const f of ["png", "jpeg", "webp"] as const) {
      const r = await preparePostPhoto(await image(800, 600, f));
      assert.ok(r.ok, f);
      if (!r.ok) continue;
      assert.equal(bytesType(r.jpg), "image/jpeg");
      assert.deepEqual([r.width, r.height], [800, 600]);
    }
  });

  it("GIF, PDF and loose bytes are rejected by content, not by extension", async () => {
    assert.deepEqual(await preparePostPhoto(await image(400, 400, "gif")), { ok: false, error: "foto_tipo" });
    assert.deepEqual(await preparePostPhoto(new TextEncoder().encode("%PDF-1.7 não é imagem")), { ok: false, error: "foto_tipo" });
  });

  it("under 250 px is rejected; too large is rejected; empty is rejected", async () => {
    assert.deepEqual(await preparePostPhoto(await image(240, 600, "png")), { ok: false, error: "foto_pequena" });
    assert.deepEqual(await preparePostPhoto(new Uint8Array(PHOTO_INPUT_MAX + 1)), { ok: false, error: "foto_tamanho" });
    assert.deepEqual(await preparePostPhoto(new Uint8Array()), { ok: false, error: "foto_tamanho" });
  });

  it("shrinks to at most 2048 px and strips metadata", async () => {
    const large = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#808080" } })
      .withMetadata({ exif: { IFD0: { Copyright: "segredo" } } })
      .jpeg()
      .toBuffer();
    const r = await preparePostPhoto(large);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual([r.width, r.height], [2048, 1024]);
    assert.equal((await sharp(r.jpg).metadata()).exif, undefined);
  });
});
