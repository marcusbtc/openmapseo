import "server-only";

import type { Readings } from "@/features/pre-analysis/types";
import { clientBrand } from "@/features/reports/brand";
import { readBrand, type ClientBrand } from "@/features/reports/brand-base";
import { isShareToken } from "@/features/reports/share-token";
import { db } from "@/platform/db/db";

import { isProposalLanguage, readFindings, snapshotFromPreAnalysis, storedOffer, type ProposalFindings, type ProposalLanguage, type ProposalOffer } from "./model";

type Row = Awaited<ReturnType<typeof db.proposal.findFirstOrThrow>>;

export async function savePreAnalysisSnapshot(accountId: string, placeId: string, depth: string, readings: Readings): Promise<string> {
  const row = await db.preAnalysisSnapshot.create({ data: { accountId, placeId, name: readings.ficha.nome.slice(0, 200), depth, dataJson: JSON.stringify(snapshotFromPreAnalysis(readings)) } });
  return row.id;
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
