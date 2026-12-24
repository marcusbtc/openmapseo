import "server-only";

import { withBusiness } from "@/features/businesses/address";
import { businessPlace } from "@/features/businesses/region-store";
import { storedRanks } from "@/features/grid/store";
import { forView, savedHref } from "@/features/pre-analysis/address";
import { findingsFromPreAnalysis, findingsFromReadings, isProposalLanguage, readSnapshot, storedOffer, withoutOpenItems, type ProposalFindings, type ProposalLanguage, type ProposalOffer } from "@/features/proposals/model";
import { ownProposal } from "@/features/proposals/store";
import { readProfileReadings } from "@/features/recommendations/readings";
import { storedRecommendations } from "@/features/recommendations/service";
import { clientBrand } from "@/features/reports/brand";
import type { ClientBrand } from "@/features/reports/brand-base";
import { sees } from "@/features/team/roles";
import { db } from "@/platform/db/db";

import { buildDeck, type GridSnapshot, type PresentSource, type Slide } from "./model";

export type LoadedDeck = { source: PresentSource; language: ProposalLanguage; slides: Slide[]; brand: ClientBrand; readAt: string | null; backHref: string; businessName: string };

async function gridSnapshot(accountId: string, profileId: string | null): Promise<GridSnapshot | null> {
  if (!profileId) return null;
  const row = await db.gridReading.findFirst({ where: { accountId, profileId, source: "real" }, orderBy: { readAt: "desc" }, select: { keyword: true, size: true, pointsJson: true } });
  if (!row) return null;
  const points = storedRanks(row.pointsJson) as Array<{ rank: number | null; row?: number; column?: number }>;
  const ordered = [...points].sort((a, b) => (a.row ?? 0) - (b.row ?? 0) || (a.column ?? 0) - (b.column ?? 0));
  return { keyword: row.keyword, size: row.size, ranks: ordered.map((p) => p.rank) };
}

async function latestOffer(accountId: string, where: { profileId?: string; preAnalysisId?: string }): Promise<{ offer: ProposalOffer; language: ProposalLanguage } | null> {
  const row = await db.proposal.findFirst({ where: { accountId, ...where }, orderBy: { createdAt: "desc" }, select: { offerJson: true, language: true } });
  return row ? { offer: storedOffer(row.offerJson), language: isProposalLanguage(row.language) ? row.language : "en" } : null;
}

type Loaded = { findings: ProposalFindings; offer: ProposalOffer | null; language: ProposalLanguage; profileId: string | null; backHref: string };

async function fromProposal(accountId: string, id: string, perfis: readonly string[] | null): Promise<Loaded | null> {
  const found = await ownProposal(accountId, id);
  if (!found) return null;
  if (found.row.profileId && !sees(perfis ? [...perfis] : null, found.row.profileId)) return null;
  return { findings: found.findings, offer: found.offer, language: found.language, profileId: found.row.profileId, backHref: "/app/prospect-proposals" };
}

async function fromPreAnalysis(accountId: string, id: string, language: ProposalLanguage): Promise<Loaded | null> {
  const snap = await db.preAnalysisSnapshot.findFirst({ where: { id, accountId } });
  const data = snap ? readSnapshot(snap.dataJson) : null;
  if (!snap || !data) return null;
  const offer = await latestOffer(accountId, { preAnalysisId: snap.id });
  return { findings: findingsFromPreAnalysis(data, snap.placeId, snap.createdAt), offer: offer?.offer ?? null, language: offer?.language ?? language, profileId: null, backHref: savedHref(snap.id) };
}

async function fromProfile(accountId: string, id: string, perfis: readonly string[] | null, language: ProposalLanguage): Promise<Loaded | null> {
  if (!sees(perfis ? [...perfis] : null, id)) return null;
  const offer = await latestOffer(accountId, { profileId: id });
  const deckLanguage = offer?.language ?? language;
  const [readings, recommended] = await Promise.all([readProfileReadings(accountId, id), storedRecommendations(accountId, id)]);
  if (!readings) return null;
  const actions = recommended && recommended.language === deckLanguage ? recommended.actions : [];
  return { findings: findingsFromReadings(readings, actions), offer: offer?.offer ?? null, language: deckLanguage, profileId: id, backHref: "/app/prospect-proposals" };
}

export async function loadDeck(accountId: string, perfis: readonly string[] | null, source: PresentSource, language: ProposalLanguage, clientView = false): Promise<LoadedDeck | null> {
  const loaded = source.kind === "proposal" ? await fromProposal(accountId, source.id, perfis) : source.kind === "pre" ? await fromPreAnalysis(accountId, source.id, language) : await fromProfile(accountId, source.id, perfis, language);
  if (!loaded) return null;
  const [grid, brand, presented] = await Promise.all([gridSnapshot(accountId, loaded.profileId), clientBrand(accountId), businessPlace(accountId, loaded.profileId)]);
  return {
    source,
    language: loaded.language,
    slides: buildDeck({ findings: clientView ? withoutOpenItems(loaded.findings) : loaded.findings, offer: loaded.offer, grid }),
    brand,
    readAt: loaded.findings.readAt,
    backHref: withBusiness(source.kind === "pre" ? forView(loaded.backHref, clientView) : loaded.backHref, presented ? loaded.profileId : null),
    businessName: loaded.findings.business.name,
  };
}
