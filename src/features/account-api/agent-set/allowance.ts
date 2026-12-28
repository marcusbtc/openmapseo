import "server-only";

import { db } from "@/platform/db/db";

const DAY_MS = 24 * 3600_000;
export const MAX_CREDITS_PER_DAY = 10_000;

export type Allowance = { creditsPerDay: number; left: number };

export async function readAllowance(accountId: string, now = new Date()): Promise<Allowance> {
  const row = await db.agentAllowance.findUnique({ where: { accountId } });
  if (!row) return { creditsPerDay: 0, left: 0 };
  return { creditsPerDay: row.creditsPerDay, left: now.getTime() - row.startedAt.getTime() >= DAY_MS ? row.creditsPerDay : row.left };
}

export async function hasAgentThatAsks(accountId: string): Promise<boolean> {
  const [allowance, approval] = await Promise.all([db.agentAllowance.findUnique({ where: { accountId } }), db.agentApproval.findFirst({ where: { accountId }, select: { id: true } })]);
  return Boolean(allowance ?? approval);
}

export async function offerAllowance(accountId: string): Promise<void> {
  if (await hasAgentThatAsks(accountId)) return;
  await db.agentAllowance.upsert({ where: { accountId }, create: { accountId, creditsPerDay: 0, left: 0 }, update: { updatedAt: new Date() } });
}

export function creditsFrom(value: unknown): number | null {
  const text = String(value ?? "").trim() || "0";
  const credits = Number(text);
  return /^\d+$/.test(text) && credits <= MAX_CREDITS_PER_DAY ? credits : null;
}

export async function setAllowance(accountId: string, userId: string, creditsPerDay: number, now = new Date()): Promise<void> {
  const current = await readAllowance(accountId, now);
  const left = Math.max(0, creditsPerDay - (current.creditsPerDay - current.left));
  const values = { creditsPerDay, left, changedById: userId };
  await db.agentAllowance.upsert({ where: { accountId }, create: { accountId, startedAt: now, ...values }, update: values });
}

async function startDay(accountId: string, now: Date): Promise<void> {
  const row = await db.agentAllowance.findUnique({ where: { accountId } });
  if (!row || now.getTime() - row.startedAt.getTime() < DAY_MS) return;
  await db.agentAllowance.updateMany({ where: { accountId, startedAt: row.startedAt, creditsPerDay: row.creditsPerDay }, data: { startedAt: now, left: row.creditsPerDay } });
}

export async function takeFromAllowance(accountId: string, credits: number, now = new Date()): Promise<boolean> {
  await startDay(accountId, now);
  const taken = await db.agentAllowance.updateMany({ where: { accountId, left: { gte: credits } }, data: { left: { decrement: credits } } });
  return taken.count === 1;
}
