import "server-only";

import sharp from "sharp";

import { MAX_SCREENSHOT_BYTES } from "./bug-options";

const LONGEST_SIDE = 2000;
const JPEG_QUALITY = 85;

export type ScreenshotRead = { ok: true; image: Buffer | null } | { ok: false; codigo: "screenshotSize" | "screenshotFormat" };

export async function readScreenshot(value: FormDataEntryValue | null): Promise<ScreenshotRead> {
  if (!(value instanceof File) || value.size === 0) return { ok: true, image: null };
  if (value.size > MAX_SCREENSHOT_BYTES) return { ok: false, codigo: "screenshotSize" };
  try {
    const image = await sharp(Buffer.from(await value.arrayBuffer()))
      .rotate()
      .resize({ width: LONGEST_SIDE, height: LONGEST_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer();
    return { ok: true, image };
  } catch {
    return { ok: false, codigo: "screenshotFormat" };
  }
}
