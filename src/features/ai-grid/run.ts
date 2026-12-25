import { chargedGroups, keptTotal, refundKept, settlePieces, type Debit, type PaidGroup, type Refund } from "@/features/ai-overview/charges";
import { withAnalysis } from "@/features/ai-overview/mentions";
import { groupsCost, priceGroups } from "@/features/ai-overview/price-groups";
import { aiRequest, ENGINE_PRICE_ITEM, isAiCountry, readResponse, type AiCountry, type GridEngine, type MotorIa } from "@/features/ai-overview/read";
import type { Center, SpacingMeters } from "@/features/grid/lattice";
import { firstTaskStatus, inBatches } from "@/platform/dataforseo/queue";

import { aiGridSize, aiGridSpacing, cleanPrompt, CELL_TEXT, gridEngines, gridPoints, summarizeGrid, type AiGridCell, type AiGridSize, type GridSummary } from "./model";

const PARALLEL = 6;

type AiGridProfile = { id: string; name: string; site: string | null; city: string | null };

export type AiGridRecord = {
  id: string;
  accountId: string;
  profileId: string;
  reference: string;
  scheduleId: string | null;
  prompt: string;
  engines: GridEngine[];
  country: AiCountry;
  size: AiGridSize;
  spacing: SpacingMeters;
  center: Center;
  cells: AiGridCell[];
  summary: GridSummary;
  credits: number;
  costMicroUsd: number;
  doneAt: Date;
};

export type AiGridDeps = {
  now: () => Date;
  credentials: () => boolean;
  call: (request: { endpoint: string; corpo: unknown }, engine: MotorIa) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;
  existing: (accountId: string, reference: string) => Promise<{ id: string; failed: number } | null>;
  debitar: Debit;
  refund: Refund;
  save: (record: AiGridRecord) => Promise<string>;
  known: (accountId: string, profileId: string) => Promise<string[]>;
  newId: () => string;
};

export type AiGridInput = {
  accountId: string;
  profile: AiGridProfile;
  prompt: unknown;
  engines: readonly unknown[];
  size: unknown;
  spacing: unknown;
  center: Center;
  country: unknown;
  key: string;
  confirmedCost: number;
  scheduleId?: string | null;
};

export type AiGridResult =
  | { ok: true; id: string; repeated: boolean; charged: number; answers: number; failed: number; saiv: number }
  | { ok: false; code: "balance"; balance: number; cost: number }
  | { ok: false; code: "confirm"; cost: number }
  | { ok: false; code: "invalid" | "no_prompt" | "no_engine" | "no_access" | "api" };

function aiGridReference(profileId: string, key: string): `ai-grid:${string}` {
  return `ai-grid:${profileId}:${key}`;
}

export async function runAiGrid(input: AiGridInput, deps: AiGridDeps): Promise<AiGridResult> {
  const size = aiGridSize(input.size);
  const spacing = aiGridSpacing(input.spacing);
  if (!size || !spacing || !isAiCountry(input.country) || !/^[A-Za-z0-9_-]{8,64}$/.test(input.key)) return { ok: false, code: "invalid" };
  const country = input.country;
  const prompt = cleanPrompt(input.prompt);
  if (!prompt) return { ok: false, code: "no_prompt" };
  const engines = gridEngines(input.engines);
  if (!engines.length) return { ok: false, code: "no_engine" };

  const reference = aiGridReference(input.profile.id, input.key);
  const done = await deps.existing(input.accountId, reference);
  if (done) return { ok: true, id: done.id, repeated: true, charged: 0, answers: 0, failed: 0, saiv: 0 };
  if (!deps.credentials()) return { ok: false, code: "no_access" };

  const groups = priceGroups(gridPoints(input.center, size, spacing).length, engines);
  const cost = groupsCost(groups);
  if (input.confirmedCost !== cost) return { ok: false, code: "confirm", cost };
  return chargedGroups(
    { accountId: input.accountId, groups, reference },
    deps,
    (balance): AiGridResult => ({ ok: false, code: "balance", balance, cost }),
    (paid) => askAndSave({ ...input, prompt, engines, country, size, spacing, reference }, paid, deps),
  );
}

type AskedGrid = Omit<AiGridInput, "prompt" | "engines" | "country" | "size" | "spacing"> & { prompt: string; engines: GridEngine[]; country: AiCountry; size: AiGridSize; spacing: SpacingMeters; reference: string };

async function askAndSave(input: AskedGrid, paid: readonly PaidGroup[], deps: AiGridDeps): Promise<AiGridResult> {
  const { prompt, engines, country, size, spacing, reference } = input;
  const points = gridPoints(input.center, size, spacing);
  const known = await deps.known(input.accountId, input.profile.id).catch(() => []);
  const jobs = points.flatMap((point) => engines.map((engine) => ({ point, engine })));
  let spent = 0;
  const cells = await inBatches(jobs, PARALLEL, async ({ point, engine }): Promise<AiGridCell> => {
    const base = { row: point.row, column: point.column, latitude: point.latitude, longitude: point.longitude, engine };
    const empty = { ...base, ok: false, hasAnswer: false, cited: false, position: null, sentiment: null, sentence: null, mentions: [], sources: [], text: "" };
    try {
      const reply = await deps.call(aiRequest(engine, prompt, country, { point }), engine);
      spent += reply.costMicroUsd;
      const status = firstTaskStatus(reply.corpo);
      const read = reply.ok && (status === null || status === 20000) ? readResponse(engine, reply.corpo, input.profile) : null;
      if (!read) return empty;
      const reading = withAnalysis(read, input.profile.name, known);
      return {
        ...base,
        ok: true,
        hasAnswer: reading.hasAnswer,
        cited: reading.cited,
        position: reading.position ?? null,
        sentiment: reading.sentiment ?? null,
        sentence: reading.sentence ?? null,
        mentions: reading.mentions ?? [],
        sources: reading.sources.map((s) => s.domain),
        text: reading.text.slice(0, CELL_TEXT),
      };
    } catch {
      return empty;
    }
  });

  const failed = cells.filter((c) => !c.ok).length;
  const settled = await settlePieces(
    paid,
    cells.map((c) => ({ item: ENGINE_PRICE_ITEM[c.engine], ok: c.ok })),
  );
  if (failed === cells.length) return { ok: false, code: "api" };

  const summary = summarizeGrid(cells, input.profile.name);
  const record: AiGridRecord = {
    id: deps.newId(),
    accountId: input.accountId,
    profileId: input.profile.id,
    reference,
    scheduleId: input.scheduleId ?? null,
    prompt,
    engines,
    country,
    size,
    spacing,
    center: input.center,
    cells,
    summary,
    credits: keptTotal(settled),
    costMicroUsd: spent,
    doneAt: deps.now(),
  };
  const stored = (id: string): AiGridResult => ({ ok: true, id, repeated: false, charged: record.credits, answers: summary.answers, failed, saiv: summary.saiv });
  try {
    return stored(await deps.save(record));
  } catch {
    const first = await deps.existing(input.accountId, reference);
    if (first?.failed === 0) return stored(first.id);
    await refundKept(settled);
    return { ok: false, code: "api" };
  }
}
