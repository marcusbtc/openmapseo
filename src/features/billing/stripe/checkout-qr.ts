import QRCode from "qrcode";

export type CheckoutQr = { svg: string; pngDataUrl: string };

export async function checkoutQr(url: string): Promise<CheckoutQr> {
  const options = { errorCorrectionLevel: "M" as const, margin: 2 };
  const [svg, pngDataUrl] = await Promise.all([QRCode.toString(url, { ...options, type: "svg" }), QRCode.toDataURL(url, { ...options, type: "image/png", width: 360 })]);
  return { svg, pngDataUrl };
}
