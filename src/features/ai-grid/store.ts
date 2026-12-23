import "server-only";

import { randomUUID } from "node:crypto";

import { debitAiCredits, refundAiCredits } from "@/features/ai-overview/credit-store";
import { knownBusinesses } from "@/features/ai-overview/known-store";
import { engineQuotedMicro, isAiCountry, isGridEngine, type AiCountry, type GridEngine } from "@/features/ai-overview/read";
import { dataForSeoCredentials } from "@/features/engines/store";
import { readCenterInput, withinReach } from "@/features/grid/grid-center";
import { storedSpacing, type Center, type SpacingMeters } from "@/features/grid/lattice";
import { previewPlace } from "@/features/grid/store";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";

import { aiGridSize, parseCells, summarizeGrid, type AiGridCell, type AiGridSize, type GridSummary } from "./model";
import { runAiGrid, type AiGridDeps, type AiGridResult } from "./run";

type Row = NonNullable<Awaited<ReturnType<typeof db.aiGridRun.findFirst>>>;

export type AiGridRunView = {
  id: string;
  profileId: string;
  prompt: string;
  engines: GridEngine[];
  country: AiCountry;
  size: AiGridSize;
  spacing: SpacingMeters;
  center: Center;
  cells: AiGridCell[];
  summary: GridSummary;
  credits: number;
  doneAt: Date;
  scheduled: boolean;
};

export type AiGridRunSummary = { id: string; prompt: string; engines: GridEngine[]; size: number; saiv: number; answers: number; mentioned: number; doneAt: Date; scheduled: boolean };

function engines(json: string): GridEngine[] {
  try {
    const raw: unknown = JSON.parse(json);
    return Array.isArray(raw) ? raw.filter(isGridEngine) : [];
  } catch {
    return [];
  }
}

function runView(row: Row, business: string): AiGridRunView {
  const cells = parseCells(row.cellsJson);
  return {
    id: row.id,
    profileId: row.profileId,
    prompt: row.prompt,
    engines: engines(row.enginesJson),
    country: isAiCountry(row.country) ? row.country : "US",
    size: aiGridSize(row.size) ?? 3,
    spacing: storedSpacing(row.spacingMeters),
    center: { latitude: row.centerLatitude, longitude: row.centerLongitude },
    cells,
    summary: summarizeGrid(cells, business),
    credits: row.credits,
    doneAt: row.doneAt,
    scheduled: row.scheduleId !== null,
  };
}

function summaryOf(row: Pick<Row, "id" | "prompt" | "enginesJson" | "size" | "saiv" | "answers" | "mentioned" | "doneAt" | "scheduleId">): AiGridRunSummary {
  return { id: row.id, prompt: row.prompt, engines: engines(row.enginesJson), size: row.size, saiv: row.saiv, answers: row.answers, mentioned: row.mentioned, doneAt: row.doneAt, scheduled: row.scheduleId !== null };
}

type GridProfile = { id: string; name: string; site: string | null; city: string | null; category: string | null };

export type AiGridState = {
  profile: GridProfile | null;
  balance: number;
  configured: boolean;
  position: Center | null;
  runs: AiGridRunSummary[];
  current: AiGridRunView | null;
};

const HISTORY = 24;

async function activeProfile(accountId: string, profileId: string): Promise<GridProfile | null> {
  return db.googleProfile.findFirst({
    where: { accountId, active: true, id: profileId },
    select: { id: true, name: true, site: true, city: true, category: true },
  });
}

export async function listAiGridRuns(accountId: string, profileId: string, limit = HISTORY): Promise<AiGridRunSummary[]> {
  const rows = await db.aiGridRun.findMany({
    where: { accountId, profileId },
    orderBy: { doneAt: "desc" },
    take: limit,
    select: { id: true, prompt: true, enginesJson: true, size: true, saiv: true, answers: true, mentioned: true, doneAt: true, scheduleId: true },
  });
  return rows.map(summaryOf);
}

export async function readAiGrid(accountId: string, id: string): Promise<AiGridRunView | null> {
  const row = await db.aiGridRun.findFirst({ where: { accountId, id } });
  if (!row) return null;
  const profile = await db.googleProfile.findFirst({ where: { accountId, id: row.profileId }, select: { name: true } });
  return runView(row, profile?.name ?? "");
}

export async function aiGridBusiness(accountId: string, runId: string): Promise<string | null> {
  return (await db.aiGridRun.findFirst({ where: { accountId, id: runId }, select: { profileId: true } }))?.profileId ?? null;
}

export async function readAiGridState(accountId: string, profileId: string | null, runId: string | null): Promise<AiGridState> {
  const [profile, balance] = await Promise.all([profileId ? activeProfile(accountId, profileId) : null, db.creditBalance.findUnique({ where: { accountId } })]);
  const configured = dataForSeoCredentials() !== null;
  if (!profile) return { profile: null, balance: balance?.balance ?? 0, configured, position: null, runs: [], current: null };
  const [runs, place] = await Promise.all([listAiGridRuns(accountId, profile.id), previewPlace(accountId, profile.id).catch(() => null)]);
  const chosen = runId ? await db.aiGridRun.findFirst({ where: { accountId, profileId: profile.id, id: runId } }) : await db.aiGridRun.findFirst({ where: { accountId, profileId: profile.id }, orderBy: { doneAt: "desc" } });
  const position = place?.position ? { latitude: place.position.latitude, longitude: place.position.longitude } : null;
  return { profile, balance: balance?.balance ?? 0, configured, position, runs, current: chosen ? runView(chosen, profile.name) : null };
}

function liveDeps(accountId: string): AiGridDeps {
  return {
    now: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    call: (request, engine) => callDataForSeoLogged(accountId, request, engineQuotedMicro(engine)),
    existing: async (account, reference) => (await db.aiGridRun.findFirst({ where: { accountId: account, reference }, select: { id: true } }))?.id ?? null,
    debitar: debitAiCredits,
    refund: refundAiCredits,
    known: knownBusinesses,
    newId: () => randomUUID(),
    async save(record) {
      const row = await db.aiGridRun.create({
        data: {
          id: record.id,
          accountId: record.accountId,
          profileId: record.profileId,
          reference: record.reference,
          scheduleId: record.scheduleId,
          prompt: record.prompt,
          enginesJson: JSON.stringify(record.engines),
          country: record.country,
          size: record.size,
          spacingMeters: record.spacing,
          centerLatitude: record.center.latitude,
          centerLongitude: record.center.longitude,
          cellsJson: JSON.stringify(record.cells),
          answers: record.summary.answers,
          failed: record.summary.failed,
          mentioned: record.summary.mentioned,
          saiv: record.summary.saiv,
          credits: record.credits,
          costMicroUsd: record.costMicroUsd,
          doneAt: record.doneAt,
        },
      });
      return row.id;
    },
  };
}

export type AiGridRequest = { prompt: unknown; engines: readonly unknown[]; size: unknown; spacing: unknown; country: unknown; center?: unknown; key: string; confirmedCost: number };

export type AccountAiGridResult = AiGridResult | { ok: false; code: "no_profile" | "no_position" | "far_center" };

export async function runAccountAiGrid(accountId: string, request: AiGridRequest, profileId: string, scheduleId: string | null = null, deps: AiGridDeps = liveDeps(accountId)): Promise<AccountAiGridResult> {
  const profile = await activeProfile(accountId, profileId);
  if (!profile) return { ok: false, code: "no_profile" };
  const place = await previewPlace(accountId, profile.id).catch(() => null);
  const business = place?.position ? { latitude: place.position.latitude, longitude: place.position.longitude } : null;
  const asked = readCenterInput(request.center);
  if (asked === "invalid") return { ok: false, code: "invalid" };
  if (asked && business && !withinReach(business, asked)) return { ok: false, code: "far_center" };
  const center = asked ?? business;
  if (!center) return { ok: false, code: "no_position" };
  return runAiGrid(
    {
      accountId,
      profile: { id: profile.id, name: profile.name, site: profile.site, city: profile.city },
      prompt: request.prompt,
      engines: request.engines,
      size: request.size,
      spacing: request.spacing,
      center,
      country: request.country,
      key: request.key,
      confirmedCost: request.confirmedCost,
      scheduleId,
    },
    deps,
  );
}
