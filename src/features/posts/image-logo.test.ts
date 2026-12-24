import assert from "node:assert/strict";
import { describe, it } from "node:test";

import sharp from "sharp";

import { placeLogo } from "./image-logo";

const WIDTH = 1200;
const HEIGHT = 900;
const solid = (width: number, height: number, background: string) => sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();

async function transparentLogo(fill: string): Promise<Buffer> {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><circle cx="100" cy="100" r="80" fill="${fill}"/><circle cx="300" cy="100" r="80" fill="${fill}"/></svg>`)).png().toBuffer();
}

async function changedArea(image: Uint8Array, background: number[]) {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const at = (y * info.width + x) * info.channels;
      if (background.some((value, channel) => Math.abs(data[at + channel] - value) > 40)) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const box = { left: xs.reduce((a, b) => Math.min(a, b)), right: xs.reduce((a, b) => Math.max(a, b)), top: ys.reduce((a, b) => Math.min(a, b)), bottom: ys.reduce((a, b) => Math.max(a, b)) };
  return { info, box, share: ((box.right - box.left) * (box.bottom - box.top)) / (info.width * info.height), pixel: (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)] };
}

describe("logo on a post image", () => {
  it("sits whole in the lower right corner and covers under a tenth of the picture", async () => {
    const placed = await placeLogo(await solid(WIDTH, HEIGHT, "#808080"), await solid(300, 300, "#c00000"));
    const { info, box, share } = await changedArea(placed, [128, 128, 128]);
    assert.deepEqual([info.width, info.height], [WIDTH, HEIGHT]);
    assert.ok(box.left > WIDTH / 2 && box.top > HEIGHT / 2);
    assert.ok(box.right < WIDTH - 20 && box.bottom < HEIGHT - 20);
    assert.ok(share < 0.1, String(share));
  });

  it("puts a white logo on a dark plate and a dark logo on a light one", async () => {
    const background = await solid(WIDTH, HEIGHT, "#808080");
    const between = async (fill: string) => {
      const { box, pixel } = await changedArea(await placeLogo(background, await transparentLogo(fill)), [128, 128, 128]);
      return pixel(Math.round((box.left + box.right) / 2), box.top + 6)[0];
    };
    assert.ok((await between("#ffffff")) < 60);
    assert.ok((await between("#102030")) > 200);
  });

  it("rejects a file that is not an image", async () => {
    await assert.rejects(placeLogo(await solid(400, 300, "#808080"), new TextEncoder().encode("not an image")));
  });
});
