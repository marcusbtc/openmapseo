import "server-only";

import { APPROVAL_PATH } from "@/platform/auth/agents/paths";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { parseJson } from "@/platform/json";

import type { AccountContext } from "../action";
import type { Shown } from "./approval-question";

const MINUTE_MS = 60_000;
export const LINK_HOURS = 24;
const LINK_MS = LINK_HOURS * 60 * MINUTE_MS;
const REPEAT_MS = 30 * MINUTE_MS;
const TOGETHER_MS = 30 * MINUTE_MS;
const SAME_ANSWER_MS = MINUTE_MS;
const KEPT_MS = 30 * 24 * 60 * MINUTE_MS;
const REQUESTS_SHOWN = 50;

export type Request = { shown: Shown; hash: string };
export type Decision = { state: "approved"; id: string } | { state: "declined" } | { state: "waiting"; url: string; again: boolean };

const pending = (accountId: string, now: number) => ({ accountId, decidedAt: null, createdAt: { gt: new Date(now - LINK_MS) } });

async function newRequest({ accountId, key }: AccountContext, { shown, hash }: Request, now: number): Promise<string> {
  await db.agentApproval.deleteMany({ where: { accountId, createdAt: { lt: new Date(now - KEPT_MS) } } });
  const row = await db.agentApproval.create({ data: { accountId, agentId: key.id, agentName: key.name, callHash: hash, requestJson: JSON.stringify(shown), createdAt: new Date(now) } });
  return row.id;
}

export async function decisionOn(context: AccountContext, request: Request, now = Date.now()): Promise<Decision> {
  const rows = await db.agentApproval.findMany({
    where: { accountId: context.accountId, agentId: context.key.id, callHash: request.hash, createdAt: { gt: new Date(now - LINK_MS) }, OR: [{ usedAt: null }, { usedAt: { gt: new Date(now - REPEAT_MS) }, approved: true }] },
    orderBy: { createdAt: "asc" },
  });
  const approved = rows.find((row) => row.approved && row.usedAt) ?? rows.find((row) => row.approved);
  if (approved) {
    await db.agentApproval.updateMany({ where: { id: approved.id, usedAt: null }, data: { usedAt: new Date(now) } });
    return { state: "approved", id: approved.id };
  }
  const declined = rows.filter((row) => row.approved === false).map((row) => row.id);
  if (declined.length) {
    await db.agentApproval.updateMany({ where: { id: { in: declined } }, data: { usedAt: new Date(now) } });
    return { state: "declined" };
  }
  const waiting = rows[0]?.id;
  if (waiting) await db.agentApproval.updateMany({ where: { id: waiting, decidedAt: null }, data: { createdAt: new Date(now) } });
  const id = waiting ?? (await newRequest(context, request, now));
  return { state: "waiting", again: Boolean(waiting), url: `${(await publicUrl()).replace(/\/+$/, "")}${APPROVAL_PATH}?id=${id}` };
}

const unusedOf = ({ accountId, key }: AccountContext, hash: string) => ({ accountId, agentId: key.id, callHash: hash, usedAt: null });

export async function isDecided(context: AccountContext, hash: string, now = Date.now()): Promise<boolean> {
  return (await db.agentApproval.count({ where: { ...unusedOf(context, hash), decidedAt: { not: null }, createdAt: { gt: new Date(now - LINK_MS) } } })) > 0;
}

export async function forgetUnused(context: AccountContext, hash: string): Promise<void> {
  await db.agentApproval.deleteMany({ where: unusedOf(context, hash) });
}

export type WaitingRequest = { id: string; shown: Shown; earlier: boolean };
export type WaitingPage = { agentName: string; requests: WaitingRequest[] } | { state: "decided" | "expired" };

export async function waitingWith(accountId: string, id: string, now = Date.now()): Promise<WaitingPage> {
  const asked = await db.agentApproval.findFirst({ where: { id, accountId } });
  if (!asked) return { state: "expired" };
  const near = { gt: new Date(asked.createdAt.getTime() - TOGETHER_MS), lt: new Date(asked.createdAt.getTime() + TOGETHER_MS) };
  const rows = await db.agentApproval.findMany({ where: { AND: [pending(accountId, now), { agentId: asked.agentId, createdAt: near }] }, orderBy: { createdAt: "asc" }, take: REQUESTS_SHOWN });
  if (!rows.length) return { state: asked.decidedAt ? "decided" : "expired" };
  return { agentName: asked.agentName, requests: rows.map((row) => ({ id: row.id, shown: parseJson(row.requestJson) as Shown, earlier: asked.createdAt.getTime() - row.createdAt.getTime() > SAME_ANSWER_MS })) };
}

export async function decide(accountId: string, userId: string, ids: string[], approved: boolean, now = Date.now()): Promise<number> {
  const { count } = await db.agentApproval.updateMany({ where: { AND: [pending(accountId, now), { id: { in: ids } }] }, data: { approved, decidedAt: new Date(now), decidedById: userId } });
  return count;
}
