import "server-only";

import { MAIN_FIRST } from "@/features/businesses/main-id";
import { profileState } from "@/features/home/model";
import { db } from "@/platform/db/db";
import { ownersByProfile } from "@/features/team/team";
import { profilesFilter } from "@/features/team/scope";
import { auditProfile, parseProfile } from "@/features/health/health";
import { ownRating } from "@/features/gbp/own-rating";

import type { LocationRow } from "./locations";

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function readLocations(accountId: string, withTeam: boolean): Promise<LocationRow[]> {
  return readAccountLocations(accountId, withTeam, await profilesFilter());
}

export async function readAccountLocations(accountId: string, withTeam: boolean, scope: { id?: { in: string[] } }): Promise<LocationRow[]> {
  const [profiles, locations, owners] = await Promise.all([
    db.googleProfile.findMany({
      where: { accountId, active: true, ...scope },
      orderBy: MAIN_FIRST,
      take: 5000,
      select: { id: true, name: true, city: true, category: true, favorite: true, ratingHundredths: true, reviewCount: true, googleLocation: true, updatedAt: true },
    }),
    db.googleLocation.findMany({ where: { accountId }, select: { googleAccount: true, location: true, accountName: true } }),
    withTeam ? ownersByProfile(accountId) : Promise.resolve(new Map<string, string[]>()),
  ]);
  if (!profiles.length) return [];
  const ids = profiles.map((p) => p.id);
  const dates: Array<{ profileId: string; readAt: Date }> = [];
  const readings: Array<{ profileId: string; readAt: Date; profileJson: string }> = [];
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    const max = await db.healthReading.groupBy({ by: ["profileId"], where: { accountId, profileId: { in: batch } }, _max: { readAt: true } });
    for (const m of max) if (m._max.readAt) dates.push({ profileId: m.profileId, readAt: m._max.readAt });
  }
  for (let i = 0; i < dates.length; i += 200) {
    const batch = dates.slice(i, i + 200);
    readings.push(...(await db.healthReading.findMany({ where: { accountId, OR: batch }, select: { profileId: true, readAt: true, profileJson: true } })));
  }
  const latest = new Map<string, { readAt: Date; profileJson: string }>();
  for (const l of readings) latest.set(l.profileId, l);
  for (const [profileId, l] of latest) {
    if (parseProfile(readJson(l.profileJson)).ok) continue;
    const oldOnes = await db.healthReading.findMany({ where: { accountId, profileId, readAt: { lt: l.readAt } }, orderBy: { readAt: "desc" }, take: 4, select: { readAt: true, profileJson: true } });
    const good = oldOnes.find((x) => parseProfile(readJson(x.profileJson)).ok);
    if (good) latest.set(profileId, good);
  }
  const groupOf = new Map(locations.map((l) => [`${l.googleAccount}/${l.location}`, l.accountName]));

  return profiles.map((p): LocationRow => {
    const l = latest.get(p.id);
    const read = l ? parseProfile(readJson(l.profileJson)) : null;
    const a = read?.ok ? auditProfile(read.profile) : null;
    const readyItems = a ? a.items.filter((i) => i.estado === "ok").length : null;
    const rating = ownRating(p, read?.ok && l ? { readAt: l.readAt, googleRating: read.profile.googleRating, reviewCount: read.profile.reviewCount } : null);
    return {
      id: p.id,
      nome: p.name,
      cidade: p.city,
      categoria: p.category,
      grupo: p.googleLocation ? (groupOf.get(p.googleLocation) ?? null) : null,
      principal: p.favorite,
      nota: rating.rating,
      avaliacoes: rating.reviewCount,
      saude: a ? a.nota : null,
      prontos: readyItems,
      total: a ? a.items.length : null,
      lidaEm: a && l ? l.readAt : null,
      estado: a && l ? profileState({ nota: a.nota, prontos: readyItems ?? 0, total: a.items.length, lidaEm: l.readAt, items: a.items, groups: [] }) : "sem_leitura",
      owners: owners.get(p.id) ?? [],
    };
  });
}
