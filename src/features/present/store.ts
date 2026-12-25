import "server-only";

import { withBusiness } from "@/ui/app/business-address";
import { businessPlace } from "@/features/businesses/region-store";
import { storedRanks } from "@/features/grid/store";
import { forView, savedHref } from "@/features/pre-analysis/address";
import { readSnapshot } from "@/features/pre-analysis/snapshot";
import { readProfileReadings } from "@/features/recommendations/readings";
import { storedRecommendations } from "@/features/recommendations/service";
import { clientBrand } from "@/features/reports/brand/brand";
import type { ClientBrand } from "@/features/reports/brand/brand-base";
import { sees } from "@/platform/auth/roles";
import { db } from "@/platform/db/db";

import { findingsFromPreAnalysis, findingsFromReadings, withoutOpenItems, type Findings, type PresentLanguage } from "./findings";
import { buildDeck, type GridSnapshot, type PresentSource, type Slide } from "./model";

export type LoadedDeck = { source: PresentSource; language: PresentLanguage; slides: Slide[]; brand: ClientBrand; readAt: string | null; backHref: string; businessName: string };

async function gridSnapshot(accountId: string, profileId: string | null): Promise<GridSnapshot | null> {
  if (!profileId) return null;
  const row = await db.gridReading.findFirst({ where: { accountId, profileId, source: "real" }, orderBy: { readAt: "desc" }, select: { keyword: true, size: true, pointsJson: true } });
  if (!row) return null;
  const points = storedRanks(row.pointsJson) as Array<{ rank: number | null; row?: number; column?: number }>;
  const ordered = [...points].sort((a, b) => (a.row ?? 0) - (b.row ?? 0) || (a.column ?? 0) - (b.column ?? 0));
  return { keyword: row.keyword, size: row.size, ranks: ordered.map((p) => p.rank) };
}

type Loaded = { findings: Findings; language: PresentLanguage; profileId: string | null; backHref: string };

async function fromPreAnalysis(accountId: string, id: string, language: PresentLanguage): Promise<Loaded | null> {
  const snap = await db.preAnalysisSnapshot.findFirst({ where: { id, accountId } });
  const data = snap ? readSnapshot(snap.dataJson) : null;
  if (!snap || !data) return null;
  return { findings: findingsFromPreAnalysis(data, snap.placeId, snap.createdAt), language, profileId: null, backHref: savedHref(snap.id) };
}

async function fromProfile(accountId: string, id: string, profiles: readonly string[] | null, language: PresentLanguage): Promise<Loaded | null> {
  if (!sees(profiles ? [...profiles] : null, id)) return null;
  const [readings, recommended] = await Promise.all([readProfileReadings(accountId, id), storedRecommendations(accountId, id)]);
  if (!readings) return null;
  const actions = recommended && recommended.language === language ? recommended.actions : [];
  return { findings: findingsFromReadings(readings, actions), language, profileId: id, backHref: "/app" };
}

export async function loadDeck(accountId: string, profiles: readonly string[] | null, source: PresentSource, language: PresentLanguage, clientView = false): Promise<LoadedDeck | null> {
  const loaded = source.kind === "pre" ? await fromPreAnalysis(accountId, source.id, language) : await fromProfile(accountId, source.id, profiles, language);
  if (!loaded) return null;
  const [grid, brand, presented] = await Promise.all([gridSnapshot(accountId, loaded.profileId), clientBrand(accountId), businessPlace(accountId, loaded.profileId)]);
  return {
    source,
    language: loaded.language,
    slides: buildDeck({ findings: clientView ? withoutOpenItems(loaded.findings) : loaded.findings, grid }),
    brand,
    readAt: loaded.findings.readAt,
    backHref: withBusiness(source.kind === "pre" ? forView(loaded.backHref, clientView) : loaded.backHref, presented ? loaded.profileId : null),
    businessName: loaded.findings.business.name,
  };
}
