import { checkOutsideUrl } from "@/platform/outside/address";

export function allowedUrl(raw: string | null | undefined): URL | null {
  const text = raw?.trim();
  if (!text) return null;
  const checked = checkOutsideUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  if (!checked.ok) return null;
  checked.url.hash = "";
  return checked.url;
}
