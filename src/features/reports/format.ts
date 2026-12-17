export function siteDomain(site: string | null | undefined): string | null {
  const raw = site?.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.replace(/^www\./i, "") || raw;
  } catch {
    return raw;
  }
}
