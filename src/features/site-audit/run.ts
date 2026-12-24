import "server-only";

import { readOffers } from "@/features/offers/store";
import { prisma } from "@/platform/db/prisma";
import { pagesWithImpressions } from "@/platform/google-business/search-console";
import { limitExceeded } from "@/platform/rate-limit";

import { audit, homeUnread, resultOf, type AuditResult } from "./analyze";
import { pageReader } from "./fetch-page";
import { allowedUrl } from "./network";
import { readProducts, readSite, type UnreadReason } from "./read-site";
import { auditShop } from "./shop";
import { measureSpeed } from "./speed";

const HISTORY = 12;

export type AuditPoint = { at: Date; score: number };

export type LatestAudit = { em: Date; result: AuditResult; anterior: number | null; history: AuditPoint[]; shopHistory: AuditPoint[] };

export async function latestAudit(accountId: string, profileId: string): Promise<LatestAudit | null> {
  const rows = await prisma.siteAudit.findMany({
    where: { accountId, profileId },
    orderBy: { createdAt: "desc" },
    take: HISTORY,
    select: { createdAt: true, result: true, score: true },
  });
  const usable = rows.flatMap((row) => {
    const result = resultOf(row.result);
    return result && !homeUnread(result) ? [{ em: row.createdAt, result, score: row.score }] : [];
  });
  if (!usable[0]) return null;
  const oldestFirst = [...usable].reverse();
  return {
    em: usable[0].em,
    result: usable[0].result,
    anterior: usable[1]?.score ?? null,
    history: oldestFirst.map((row) => ({ at: row.em, score: row.score })),
    shopHistory: oldestFirst.flatMap((row) => (row.result.shop ? [{ at: row.em, score: row.result.shop.score }] : [])),
  };
}

const AUDIT_WAIT_MS = 2 * 60_000;

export async function runLimitedAudit(accountId: string, profileId: string): Promise<{ ok: true; result: AuditResult } | { ok: false; erro: AuditFailure | "espera" }> {
  if (limitExceeded("auditoria-site", `${accountId}:${profileId}`, 1, AUDIT_WAIT_MS)) return { ok: false, erro: "espera" };
  return runAudit(accountId, profileId);
}

export type AuditFailure = "sem_perfil" | "sem_site" | "endereco" | UnreadReason;

export async function runAudit(accountId: string, profileId: string): Promise<{ ok: true; result: AuditResult } | { ok: false; erro: AuditFailure }> {
  const profile = await prisma.googleProfile.findFirst({
    where: { accountId, active: true, id: profileId },
    select: { id: true, name: true, phone: true, address: true, city: true, site: true, placeId: true, cid: true },
  });
  if (!profile) return { ok: false, erro: "sem_perfil" };
  if (!profile.site?.trim()) return { ok: false, erro: "sem_site" };
  const url = allowedUrl(profile.site);
  if (!url) return { ok: false, erro: "endereco" };

  const speedPage = measureSpeed(url.toString());
  const indexedPages = pagesWithImpressions(accountId, profile.site);
  const offersPage = readOffers(accountId, profile.id).catch(() => null);

  const read = pageReader();
  const reading = await readSite(url.toString(), read);
  if (!reading.ok) {
    void Promise.allSettled([speedPage, indexedPages, offersPage]);
    return { ok: false, erro: reading.reason };
  }
  const { initial, pages } = reading;

  const [psi, indexed, offers, products] = await Promise.all([speedPage, indexedPages, offersPage, readProducts(pages, read)]);
  const speed = psi ?? { source: "tempo" as const, ms: initial.ms };
  const services = offers?.ok ? offers.offers.services.map((s) => s.name) : [];

  const result: AuditResult = {
    ...audit({
      site: initial.url,
      perfil: { nome: profile.name, telefone: profile.phone, endereco: profile.address, cidade: profile.city, placeId: profile.placeId, cid: profile.cid },
      servicos: services,
      paginas: pages.map(({ url: address, status, html, ms }) => ({ url: address, status, html, ms })),
      velocidade: speed,
      indexadas: indexed,
    }),
    shop: auditShop({ pages, products, speed }),
  };

  await prisma.siteAudit.create({
    data: { accountId, profileId: profile.id, site: result.site, score: result.score, result: JSON.parse(JSON.stringify(result)) },
  });
  const oldItems = await prisma.siteAudit.findMany({ where: { accountId, profileId: profile.id }, orderBy: { createdAt: "desc" }, skip: HISTORY, select: { id: true } });
  if (oldItems.length) await prisma.siteAudit.deleteMany({ where: { id: { in: oldItems.map((v) => v.id) } } });

  return { ok: true, result };
}
