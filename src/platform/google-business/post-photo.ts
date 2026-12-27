import sharp from "sharp";

export const PHOTO_INPUT_MAX = 5.5 * 1024 * 1024;
const PHOTO_OUTPUT_MAX = 5 * 1024 * 1024;
const PHOTO_SIDE_MIN = 250;
const SIDE_MAX = 2048;

export type PhotoError = "foto_tipo" | "foto_tamanho" | "foto_pequena" | "foto_falhou";

export function bytesType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  return null;
}

export async function preparePostPhoto(bytes: Uint8Array): Promise<{ ok: true; jpg: Buffer; width: number; height: number } | { ok: false; error: PhotoError }> {
  if (!bytes.length || bytes.length > PHOTO_INPUT_MAX) return { ok: false, error: "foto_tamanho" };
  if (!bytesType(bytes)) return { ok: false, error: "foto_tipo" };
  try {
    const base = sharp(Buffer.from(bytes), { limitInputPixels: 50_000_000 }).rotate();
    const meta = await base.metadata();
    const [l, a] = meta.orientation && meta.orientation >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
    if (!l || !a || l < PHOTO_SIDE_MIN || a < PHOTO_SIDE_MIN) return { ok: false, error: "foto_pequena" };
    for (const quality of [86, 76, 64]) {
      const { data, info } = await base
        .clone()
        .resize({ width: SIDE_MAX, height: SIDE_MAX, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (data.length <= PHOTO_OUTPUT_MAX) return { ok: true, jpg: data, width: info.width, height: info.height };
    }
    return { ok: false, error: "foto_tamanho" };
  } catch {
    return { ok: false, error: "foto_falhou" };
  }
}
