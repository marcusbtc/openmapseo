import "server-only";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import type { Target } from "@/features/extension/target";
import { microUsd } from "@/features/gbp/money";
import { paymentsHeld } from "@/features/billing/stripe/reversal-store";
import { decideSpend, LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import type { CallFn, FlowDeps, LogEntry, Status } from "./flow";
import { ehMotor, type Motor } from "./prices";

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
  if (!ehMotor(l.engine)) throw new Error("motor desconhecido");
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

export function dataForSeoCredentials(): { login: string; senha: string } | null {
  const login = process.env.DATAFORSEO_LOGIN?.trim() ?? "";
  const password = process.env.DATAFORSEO_PASSWORD?.trim() ?? "";
  return login && password ? { login, senha: password } : null;
}

function callFrom(accountId: string): CallFn {
  return async (endpoint, body) => {
    const cred = dataForSeoCredentials();
    if (!cred) return { ok: false, body: null, costMicroUsd: 0, error: "DataForSEO not configured" };
    const r = await callDataForSeo(
      { endpoint, body, quotedCostMicroUsd: microUsd(0), metodo: body === undefined ? "GET" : "POST" },
      { fetch, login: cred.login, password: cred.senha },
    );
    if (body !== undefined || r.registro.costMicroUsd > 0) {
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint: endpoint.split("/task_get/")[0],
          costMicroUsd: r.registro.costMicroUsd,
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
      const l = await db.engineAnalysis.update({
        where: { id },
        data: {
          ...(p.status ? { status: p.status } : {}),
          ...(p.task !== undefined ? { taskJson: p.task ? JSON.stringify(p.task) : null } : {}),
          ...(p.result !== undefined ? { resultJson: JSON.stringify(p.result) } : {}),
          ...(p.costMicroUsd !== undefined ? { costMicroUsd: p.costMicroUsd } : {}),
          ...(p.error !== undefined ? { error: p.error } : {}),
        },
      });
      return fromRow(l);
    },
    async debit(account, credits, reference, engine) {
      return db.$transaction(async (tx) => {
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        const d = decideSpend({ balance: balanceRow.balance, referenceExists: Boolean(existing), credits, held: await paymentsHeld(tx, account) });
        if (d.kind === "insuficiente") return { ok: false as const, balance: d.balance, requested: d.requested };
        if (d.kind === "ja_lancado") return { ok: true as const, charged: 0 };
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: d.balanceAfter } });
        await tx.creditMovement.create({
          data: { accountId: account, type: "gasto", credits: -d.credits, item: `motor:${engine}`, reference, balanceAfter: d.balanceAfter },
        });
        return { ok: true as const, charged: d.credits };
      });
    },
    async adjustCallCost(account, taskId, costMicroUsd) {
      await db.providerCall.updateMany({ where: { accountId: account, provider: "dataforseo", taskId }, data: { costMicroUsd } });
    },
    async refund(account, credits, reference, engine) {
      if (credits <= 0) return;
      await db.$transaction(async (tx) => {
        const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        if (existing) return;
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const after = balanceRow.balance + credits;
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: after } });
        await tx.creditMovement.create({
          data: { accountId: account, type: "reembolso", credits, item: `motor:${engine}`, reference, balanceAfter: after },
        });
      });
    },
  };
}

export type AnalysisSummary = { id: string; engine: Motor; status: Status; credits: number; error: string | null; createdAt: Date };

export async function listAnalyses(accountId: string, limit = 50): Promise<AnalysisSummary[]> {
  const rows = await db.engineAnalysis.findMany({
    where: { accountId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, engine: true, status: true, credits: true, error: true, createdAt: true },
  });
  return rows.flatMap((l) => (ehMotor(l.engine) ? [{ id: l.id, engine: l.engine, status: l.status as Status, credits: l.credits, error: l.error, createdAt: l.createdAt }] : []));
}

export async function balanceOf(accountId: string): Promise<number> {
  return (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
}

export async function latestForTarget(accountId: string, engine: Motor, targetKey: string, since: Date): Promise<LogEntry | null> {
  const l = await db.engineAnalysis.findFirst({
    where: { accountId, engine, targetKey, OR: [{ status: "rodando" }, { status: "pronta", createdAt: { gte: since } }] },
    orderBy: { createdAt: "desc" },
  });
  return l ? fromRow(l) : null;
}
