import "server-only";

import { callDataForSeo, dataForSeoCredentials } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { usesHosted } from "@/platform/hosted/state";
import type { Target } from "@/features/extension/target";
import { microUsd } from "@/platform/money";
import { bookCharge, refundCharge } from "@/features/gbp/charges";

import type { CallFn, FlowDeps, LogEntry, Status } from "./flow";
import { isEngine, enginePurchase, type Engine } from "./prices";

type AnalysisRow = Awaited<ReturnType<typeof db.engineAnalysis.findFirst>>;

function fromRow(l: NonNullable<AnalysisRow>): LogEntry {
  const readRow = (t: string | null) => {
    if (!t) return null;
    try {
      return JSON.parse(t) as unknown;
    } catch {
      return null;
    }
  };
  if (!isEngine(l.engine)) throw new Error("motor desconhecido");
  return {
    id: l.id,
    accountId: l.accountId,
    engine: l.engine,
    targetKey: l.targetKey,
    target: readRow(l.targetJson) as Target,
    key: l.key,
    status: l.status as Status,
    task: readRow(l.taskJson) as LogEntry["task"],
    result: readRow(l.resultJson),
    credits: l.credits,
    costMicroUsd: l.costMicroUsd,
    error: l.error,
    createdAt: l.createdAt,
  };
}

export { dataForSeoCredentials } from "@/platform/dataforseo/client";

function callFrom(accountId: string): CallFn {
  return async (endpoint, body) => {
    const cred = dataForSeoCredentials();
    if (!cred) return { ok: false, body: null, costMicroUsd: 0, error: "DataForSEO not configured" };
    const r = await callDataForSeo(
      { endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: body === undefined ? "GET" : "POST" },
      { fetch, access: cred },
    );
    if (body !== undefined || r.registro.costMicroUsd > 0) {
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint: endpoint.split("/task_get/")[0],
          costMicroUsd: r.registro.costMicroUsd,
          durationMs: r.registro.durationMs,
          httpStatus: r.registro.statusHttp,
          taskId: r.registro.taskId,
          error: r.registro.error,
        },
      });
    }
    return { ok: r.registro.ok, body: r.body, costMicroUsd: r.registro.costMicroUsd, error: r.registro.error };
  };
}

export function storeDeps(accountId: string): FlowDeps {
  return {
    now: () => new Date(),
    call: callFrom(accountId),
    async byKey(account, key) {
      const l = await db.engineAnalysis.findUnique({ where: { accountId_key: { accountId: account, key } } });
      return l ? fromRow(l) : null;
    },
    async porId(account, id) {
      const l = await db.engineAnalysis.findFirst({ where: { id, accountId: account } });
      return l ? fromRow(l) : null;
    },
    async emCache(account, engine, targetKey, since) {
      const l = await db.engineAnalysis.findFirst({
        where: { accountId: account, engine, targetKey, status: "pronta", createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
      });
      return l ? fromRow(l) : null;
    },
    async create(d) {
      const l = await db.engineAnalysis.create({
        data: {
          accountId: d.accountId,
          engine: d.engine,
          targetKey: d.targetKey,
          targetJson: JSON.stringify(d.target),
          key: d.key,
          status: d.status,
          credits: d.credits,
          costMicroUsd: d.costMicroUsd,
          createdAt: d.createdAt,
        },
      });
      return fromRow(l);
    },
    async update(id, p) {
      await db.engineAnalysis.updateMany({
        where: { id, status: "rodando" },
        data: {
          ...(p.status ? { status: p.status } : {}),
          ...(p.task !== undefined ? { taskJson: p.task ? JSON.stringify(p.task) : null } : {}),
          ...(p.result !== undefined ? { resultJson: JSON.stringify(p.result) } : {}),
          ...(p.costMicroUsd !== undefined ? { costMicroUsd: p.costMicroUsd } : {}),
          ...(p.error !== undefined ? { error: p.error } : {}),
        },
      });
      return fromRow(await db.engineAnalysis.findUniqueOrThrow({ where: { id } }));
    },
    debit: (account, credits, reference, engine, target) => bookCharge(account, `motor:${engine}`, credits, reference, { source: "real" }, enginePurchase(engine, target)),
    async adjustCallCost(account, taskId, costMicroUsd) {
      if (usesHosted("data")) return;
      await db.providerCall.updateMany({ where: { accountId: account, provider: "dataforseo", taskId }, data: { costMicroUsd } });
    },
    refund: (account, credits, reference, engine) => refundCharge(account, `motor:${engine}`, credits, reference),
  };
}

export type AnalysisSummary = { id: string; engine: Engine; status: Status; credits: number; error: string | null; createdAt: Date };

export async function listAnalyses(accountId: string, limit = 50): Promise<AnalysisSummary[]> {
  const rows = await db.engineAnalysis.findMany({
    where: { accountId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, engine: true, status: true, credits: true, error: true, createdAt: true },
  });
  return rows.flatMap((l) => (isEngine(l.engine) ? [{ id: l.id, engine: l.engine, status: l.status as Status, credits: l.credits, error: l.error, createdAt: l.createdAt }] : []));
}

export async function readyForTargets(accountId: string, engine: Engine, targetKeys: readonly string[], since: Date): Promise<LogEntry[]> {
  if (!targetKeys.length) return [];
  const rows = await db.engineAnalysis.findMany({
    where: { accountId, engine, targetKey: { in: [...targetKeys] }, status: "pronta", createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
  });
  const seen = new Set<string>();
  return rows.map(fromRow).filter((entry) => !seen.has(entry.targetKey) && seen.add(entry.targetKey));
}

export async function latestForTarget(accountId: string, engine: Engine, targetKey: string, since: Date): Promise<LogEntry | null> {
  const l = await db.engineAnalysis.findFirst({
    where: { accountId, engine, targetKey, OR: [{ status: "rodando" }, { status: "pronta", createdAt: { gte: since } }] },
    orderBy: { createdAt: "desc" },
  });
  return l ? fromRow(l) : null;
}
