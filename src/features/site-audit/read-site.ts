import { choosePages, type ParsedPage } from "./analyze";

export type SitePage = ParsedPage & { refused: boolean; asBrowser: boolean };

export type PageReader = (address: string, asBrowser: boolean) => Promise<SitePage>;

export type UnreadReason = "site_bloqueado" | "fora_do_ar" | "sem_leitura";

export type SiteReading = { ok: true; initial: SitePage; pages: SitePage[] } | { ok: false; reason: UnreadReason };

const BATCH = 3;

export function unreadReason(initial: SitePage): UnreadReason | null {
  if (initial.refused) return "site_bloqueado";
  if (initial.status === 0 || initial.status >= 500) return "fora_do_ar";
  if (initial.status >= 400 || !initial.html.trim()) return "sem_leitura";
  return null;
}

export async function readSite(start: string, read: PageReader): Promise<SiteReading> {
  const initial = await read(start, false);
  const reason = unreadReason(initial);
  if (reason) return { ok: false, reason };
  const others = choosePages(initial.html, initial.url);
  const pages: SitePage[] = [initial];
  for (let i = 0; i < others.length; i += BATCH) {
    const batch = await Promise.all(others.slice(i, i + BATCH).map((address) => read(address, initial.asBrowser)));
    pages.push(...batch.filter((page) => !page.refused));
  }
  return { ok: true, initial, pages };
}
