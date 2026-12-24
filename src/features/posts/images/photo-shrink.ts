export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_ORIGINAL_MAX = 20 * 1024 * 1024;
const PHOTO_SIDE = 2048;

export async function shrinkPhoto(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f).catch(() => {
    throw new Error("foto_falhou");
  });
  if (bmp.width < 250 || bmp.height < 250) throw new Error("foto_pequena");
  const k = Math.min(1, PHOTO_SIDE / Math.max(bmp.width, bmp.height));
  const screen = document.createElement("canvas");
  screen.width = Math.round(bmp.width * k);
  screen.height = Math.round(bmp.height * k);
  const ctx = screen.getContext("2d");
  if (!ctx) throw new Error("foto_falhou");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, screen.width, screen.height);
  ctx.drawImage(bmp, 0, 0, screen.width, screen.height);
  return new Promise((ok, failure) => screen.toBlob((b) => (b ? ok(b) : failure(new Error("foto_falhou"))), "image/jpeg", 0.88));
}
