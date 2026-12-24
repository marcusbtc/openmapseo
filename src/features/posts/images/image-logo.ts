import sharp from "sharp";

const LOGO_WIDTH = 0.18;
const LOGO_HEIGHT = 0.12;
const MARGIN = 0.03;
const PADDING = 0.14;
const LIGHT_LOGO = 200;
const LIGHT_PLATE = "#ffffff";
const DARK_PLATE = "#092742";

function plate(width: number, height: number, fill: string): Buffer {
  const radius = Math.round(Math.min(width, height) * 0.18);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="${fill}" fill-opacity="0.94"/></svg>`);
}

async function brightness(logo: Buffer): Promise<number> {
  const { data, info } = await sharp(logo).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  let light = 0;
  let weight = 0;
  for (let at = 0; at < data.length; at += info.channels) {
    const alpha = data[at + 3];
    light += (0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2]) * alpha;
    weight += alpha;
  }
  return weight ? light / weight : 0;
}

export async function placeLogo(image: Uint8Array, logo: Uint8Array): Promise<Uint8Array> {
  const { width, height } = await sharp(image).metadata();
  const box = { width: Math.round(width * LOGO_WIDTH), height: Math.round(height * LOGO_HEIGHT) };
  const trimmed = await sharp(logo).trim().png().toBuffer().catch(() => sharp(logo).png().toBuffer());
  const { data: mark, info } = await sharp(trimmed).resize({ ...box, fit: "inside" }).png().toBuffer({ resolveWithObject: true });
  const { isOpaque } = await sharp(mark).stats();
  const padding = Math.round(box.height * PADDING);
  const outer = { width: info.width + 2 * padding, height: info.height + 2 * padding };
  const margin = Math.round(width * MARGIN);
  const left = width - margin - outer.width;
  const top = height - margin - outer.height;
  const fill = !isOpaque && (await brightness(mark)) > LIGHT_LOGO ? DARK_PLATE : LIGHT_PLATE;
  const placed = await sharp(image)
    .composite([
      { input: plate(outer.width, outer.height, fill), left, top },
      { input: mark, left: left + padding, top: top + padding },
    ])
    .jpeg({ quality: 94 })
    .toBuffer();
  return new Uint8Array(placed);
}
