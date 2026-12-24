import "server-only";

import { movementItemName, movementTypeName, type MovementType } from "@/features/account-api/price-names";
import { db } from "@/platform/db/db";

import { creditsCsv, CSV_LIMIT, labelKey, monthRange, monthsBetween, profileOfReference, storedTypes, type CsvHeader } from "./model";
import { creditUsage, usageWindowStart, type CreditUsage } from "./usage";

export type CreditMovementView = {
  id: string;
  at: Date;
  type: MovementType;
  item: string;
  label: string;
  credits: number;
  balanceAfter: number;
  profile: { id: string; name: string } | null;
};

export type CreditQuery = { type: MovementType | null; month: string | null; timeZone: string };

function whereOf(accountId: string, q: CreditQuery) {
  const range = q.month ? monthRange(q.month, q.timeZone) : null;
  return {
    accountId,
    ...(q.type ? { type: storedTypes(q.type) } : {}),
    ...(range ? { createdAt: { gte: range.from, lt: range.to } } : {}),
  };
}

const ORDER = [{ createdAt: "desc" as const }, { id: "desc" as const }];
const SELECT = { id: true, type: true, credits: true, item: true, reference: true, balanceAfter: true, createdAt: true } as const;

type Row = { id: string; type: string; credits: number; item: string; reference: string; balanceAfter: number; createdAt: Date };

async function profileNames(accountId: string): Promise<Map<string, string>> {
  const rows = await db.googleProfile.findMany({ where: { accountId }, select: { id: true, name: true } });
  return new Map(rows.map((row) => [row.id, row.name]));
}

function view(row: Row, names: ReadonlyMap<string, string>, ids: ReadonlySet<string>): CreditMovementView {
  const profileId = profileOfReference(row.reference, ids);
  return {
    id: row.id,
    at: row.createdAt,
    type: movementTypeName(row.type),
    item: movementItemName(row.type, row.item),
    label: labelKey(row.type, row.item),
    credits: row.credits,
    balanceAfter: row.balanceAfter,
    profile: profileId ? { id: profileId, name: names.get(profileId) ?? "" } : null,
  };
}

export type CreditPage = { total: number; balance: number; movements: CreditMovementView[]; months: string[] };

export async function listCreditMovements(accountId: string, q: CreditQuery & { offset: number; limit: number; now?: Date }): Promise<CreditPage> {
  const where = whereOf(accountId, q);
  const [total, rows, balance, first, names] = await Promise.all([
    db.creditMovement.count({ where }),
    db.creditMovement.findMany({ where, orderBy: ORDER, skip: q.offset, take: q.limit, select: SELECT }),
    db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
    db.creditMovement.findFirst({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    profileNames(accountId),
  ]);
  const ids = new Set(names.keys());
  return {
    total,
    balance: balance?.balance ?? 0,
    movements: rows.map((row) => view(row, names, ids)),
    months: monthsBetween(first?.createdAt ?? null, q.now ?? new Date(), q.timeZone),
  };
}

export async function readCreditUsage(accountId: string, now: Date = new Date()): Promise<CreditUsage> {
  const rows = await db.creditMovement.findMany({
    where: { accountId, type: { in: ["gasto", "reembolso"] }, createdAt: { gte: usageWindowStart(now) } },
    select: { type: true, item: true, reference: true, credits: true, createdAt: true },
  });
  return creditUsage(rows, now);
}

export async function creditMovementsCsv(accountId: string, q: CreditQuery, texts: { header: CsvHeader; label: (key: string) => string; type: (type: MovementType) => string; account?: string }): Promise<string> {
  const [rows, names] = await Promise.all([db.creditMovement.findMany({ where: whereOf(accountId, q), orderBy: ORDER, take: CSV_LIMIT, select: SELECT }), profileNames(accountId)]);
  const ids = new Set(names.keys());
  const items = rows.map((row) => view(row, names, ids));
  return creditsCsv(
    items.map((m) => ({ at: m.at, type: m.type, typeLabel: texts.type(m.type), what: texts.label(m.label), profile: m.profile?.name ?? texts.account ?? null, credits: m.credits, balanceAfter: m.balanceAfter })),
    texts.header,
    q.timeZone,
  );
}
