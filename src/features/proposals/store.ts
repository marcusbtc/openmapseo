import "server-only";

import type { Readings } from "@/features/pre-analysis/types";
import { readProfileReadings } from "@/features/recommendations/readings";
import { storedRecommendations } from "@/features/recommendations/service";
import { clientBrand, reportBrand } from "@/features/reports/brand";
import { readBrand, type ClientBrand } from "@/features/reports/brand-base";
import { isShareToken, newShareToken } from "@/features/reports/share-token";
import { db } from "@/platform/db/db";

import {
  findingsFromPreAnalysis,
  findingsFromReadings,
  isProposalLanguage,
  readFindings,
  readOffer,
  readProspectName,
  readSnapshot,
  snapshotFromPreAnalysis,
  storedOffer,
  withoutOpenItems,
  type OfferError,
  type ProposalFindings,
  type ProposalLanguage,
  type ProposalOffer,
} from "./model";

export type ProposalSummary = {
  id: string;
  prospectName: string;
  source: "profile" | "pre_analysis";
  profileId: string | null;
  preAnalysisId: string | null;
  language: ProposalLanguage;
  pagePath: string | null;
  pdfPath: string | null;
  createdAt: Date;
  revokedAt: Date | null;
};

type Row = Awaited<ReturnType<typeof db.proposal.findFirstOrThrow>>;

export function proposalPaths(token: string | null): { pagePath: string | null; pdfPath: string | null } {
  if (!token) return { pagePath: null, pdfPath: null };
  const page = `/proposal/${encodeURIComponent(token)}`;
  return { pagePath: page, pdfPath: `${page}/pdf` };
}

function summary(row: Row): ProposalSummary {
  return {
    id: row.id,
    prospectName: row.prospectName,
    source: row.preAnalysisId ? "pre_analysis" : "profile",
    profileId: row.profileId,
    preAnalysisId: row.preAnalysisId,
    language: isProposalLanguage(row.language) ? row.language : "en",
    ...proposalPaths(row.shareToken),
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  };
}

export async function savePreAnalysisSnapshot(accountId: string, placeId: string, depth: string, readings: Readings): Promise<string> {
  const row = await db.preAnalysisSnapshot.create({ data: { accountId, placeId, name: readings.ficha.nome.slice(0, 200), depth, dataJson: JSON.stringify(snapshotFromPreAnalysis(readings)) } });
  return row.id;
}

export type SnapshotSummary = { id: string; name: string; depth: string; createdAt: Date };

export async function listPreAnalysisSnapshots(accountId: string, limit = 20): Promise<SnapshotSummary[]> {
  return db.preAnalysisSnapshot.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: limit, select: { id: true, name: true, depth: true, createdAt: true } });
}

export type CreateInput = { profileId?: string | null; preAnalysisId?: string | null; prospectName?: unknown; language: unknown; offer: unknown; hideOpenItems?: boolean };

export type CreateFailure = "no_source" | "no_profile" | "no_pre_analysis" | "prospect_name" | "language" | `offer_${OfferError}`;

async function findingsFor(accountId: string, input: CreateInput, language: ProposalLanguage): Promise<{ ok: true; findings: ProposalFindings } | { ok: false; code: CreateFailure }> {
  if (input.preAnalysisId) {
    const snap = await db.preAnalysisSnapshot.findFirst({ where: { id: input.preAnalysisId, accountId } });
    const data = snap ? readSnapshot(snap.dataJson) : null;
    if (!snap || !data) return { ok: false, code: "no_pre_analysis" };
    return { ok: true, findings: findingsFromPreAnalysis(data, snap.placeId, snap.createdAt) };
  }
  if (!input.profileId) return { ok: false, code: "no_source" };
  const [readings, recommended] = await Promise.all([readProfileReadings(accountId, input.profileId), storedRecommendations(accountId, input.profileId)]);
  if (!readings) return { ok: false, code: "no_profile" };
  return { ok: true, findings: findingsFromReadings(readings, recommended && recommended.language === language ? recommended.actions : []) };
}

export async function createProposal(accountId: string, input: CreateInput): Promise<{ ok: true; proposal: ProposalSummary } | { ok: false; code: CreateFailure }> {
  if (!isProposalLanguage(input.language)) return { ok: false, code: "language" };
  const language = input.language;
  const offer = readOffer(input.offer);
  if (!offer.ok) return { ok: false, code: `offer_${offer.error}` };
  const found = await findingsFor(accountId, input, language);
  if (!found.ok) return found;
  const name = readProspectName(input.prospectName, found.findings.business.name);
  if (!name.ok) return { ok: false, code: "prospect_name" };
  const row = await db.proposal.create({
    data: {
      accountId,
      profileId: input.preAnalysisId ? null : (input.profileId ?? null),
      preAnalysisId: input.preAnalysisId ?? null,
      prospectName: name.name,
      language,
      findingsJson: JSON.stringify(input.hideOpenItems ? withoutOpenItems(found.findings) : found.findings),
      offerJson: JSON.stringify(offer.offer),
      brandJson: JSON.stringify(await reportBrand(accountId)),
      shareToken: newShareToken(),
    },
  });
  return { ok: true, proposal: summary(row) };
}

function visibleTo(accountId: string, allowed: readonly string[] | null) {
  return allowed ? { accountId, OR: [{ profileId: null }, { profileId: { in: [...allowed] } }] } : { accountId };
}

export async function listProposals(accountId: string, limit = 100, allowed: readonly string[] | null = null): Promise<ProposalSummary[]> {
  const rows = await db.proposal.findMany({ where: visibleTo(accountId, allowed), orderBy: { createdAt: "desc" }, take: limit });
  return rows.map(summary);
}

export async function revokeProposalLink(accountId: string, id: string, allowed: readonly string[] | null = null): Promise<ProposalSummary | null> {
  const row = await db.proposal.findFirst({ where: { id, ...visibleTo(accountId, allowed) } });
  if (!row) return null;
  if (!row.shareToken) return summary(row);
  return summary(await db.proposal.update({ where: { id: row.id }, data: { shareToken: null, revokedAt: new Date() } }));
}

export type LoadedProposal = { row: Row; findings: ProposalFindings; offer: ProposalOffer; language: ProposalLanguage; brand: ClientBrand };

async function loaded(row: Row | null): Promise<LoadedProposal | null> {
  if (!row) return null;
  const findings = readFindings(row.findingsJson);
  if (!findings) return null;
  return {
    row,
    findings,
    offer: storedOffer(row.offerJson),
    language: isProposalLanguage(row.language) ? row.language : "en",
    brand: await clientBrand(row.accountId, readBrand(row.brandJson, row.prospectName)),
  };
}

export async function proposalByToken(token: string): Promise<LoadedProposal | null> {
  if (!isShareToken(token)) return null;
  return loaded(await db.proposal.findUnique({ where: { shareToken: token } }));
}

export async function ownProposal(accountId: string, id: string, allowed: readonly string[] | null = null): Promise<LoadedProposal | null> {
  return loaded(await db.proposal.findFirst({ where: { id, ...visibleTo(accountId, allowed) } }));
}
