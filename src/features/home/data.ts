import "server-only";

import { profilesFilter } from "@/features/team/scope";
import { prisma } from "@/platform/db/prisma";
import { rankBand, top3Percent } from "@/features/grid/model";
import { storedPoints } from "@/features/grid/store";
import { auditProfile, parseProfile } from "@/features/health/health";
import { ownRating, type ReadRating } from "@/features/gbp/own-rating";

import { profileState, ratingsByGroup, type HomeProfile, type ProfileGrid, type ProfileHealth } from "./model";

export type HomeData = {
  perfis: HomeProfile[];
  activeId: string | null;
  comGoogle: boolean;
  saldo: number;
  agora: Date;
};

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function readHome(accountId: string | null): Promise<HomeData> {
  if (!accountId) return { perfis: [], activeId: null, comGoogle: false, saldo: 0, agora: new Date() };
  return readAccountHome(accountId, await profilesFilter());
}

export async function readAccountHome(accountId: string, scope: { id?: { in: string[] } }): Promise<HomeData> {
  const now = new Date();
  const [rows, active, balance, google] = await Promise.all([
    prisma.googleProfile.findMany({
      where: { accountId, active: true, ...scope },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true, name: true, city: true, category: true, favorite: true, ratingHundredths: true, reviewCount: true, updatedAt: true },
    }),
    prisma.googleProfile.findFirst({
      where: { accountId, active: true },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true },
    }),
    prisma.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
    prisma.connectedAccount.count({ where: { accountId, network: "GOOGLE_BUSINESS" } }),
  ]);

  const profiles = await Promise.all(
    rows.map(async (p): Promise<HomeProfile> => {
      const [readings, latestGrid] = await Promise.all([
        prisma.healthReading.findMany({
          where: { accountId, profileId: p.id },
          orderBy: { readAt: "desc" },
          take: 5,
          select: { readAt: true, profileJson: true },
        }),
        prisma.gridReading.findFirst({
          where: { accountId, profileId: p.id },
          orderBy: { readAt: "desc" },
          select: { average: true, nearAverage: true, inTop3: true, total: true, size: true, keyword: true, pointsJson: true },
        }),
      ]);
      let health: ProfileHealth | null = null;
      let read: ReadRating | null = null;
      for (const l of readings) {
        const parsed = parseProfile(readJson(l.profileJson));
        if (!parsed.ok) continue;
        read = { readAt: l.readAt, googleRating: parsed.profile.googleRating, reviewCount: parsed.profile.reviewCount };
        const a = auditProfile(parsed.profile);
        health = {
          nota: a.nota,
          prontos: a.items.filter((i) => i.estado === "ok").length,
          total: a.items.length,
          lidaEm: l.readAt,
          items: a.items,
          groups: ratingsByGroup(a.items),
        };
        break;
      }
      const rating = ownRating(p, read);
      const grade: ProfileGrid | null = latestGrid
        ? {
            avgRank: latestGrid.nearAverage ?? latestGrid.average,
            top3Percent: top3Percent(latestGrid.inTop3, latestGrid.total),
            size: latestGrid.size,
            keyword: latestGrid.keyword,
            cells: storedPoints(latestGrid.pointsJson).map(({ row, column, rank }) => ({ row, column, band: rankBand(rank) })),
          }
        : null;
      return {
        id: p.id,
        nome: p.name,
        cidade: p.city,
        categoria: p.category,
        favorite: p.favorite,
        nota: rating.rating,
        avaliacoes: rating.reviewCount,
        saude: health,
        grade,
        estado: profileState(health),
      };
    }),
  );

  return { perfis: profiles, activeId: active?.id ?? null, comGoogle: google > 0, saldo: balance?.balance ?? 0, agora: now };
}
