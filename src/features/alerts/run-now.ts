import "server-only";

import { db } from "@/platform/db/db";

import { sendTest, watchAccount, type TestResult, type WatchResult } from "./service";

const WAIT_MS = 2 * 60_000;
const lastTest = new Map<string, number>();

export type CheckNowResult = { ok: true; watch: WatchResult } | { ok: false; codigo: "espera" };

export async function checkAlertsNow(accountId: string): Promise<CheckNowResult> {
  const latest = await db.profileWatch.findFirst({ where: { accountId }, orderBy: { readAt: "desc" }, select: { readAt: true } });
  if (latest && Date.now() - latest.readAt.getTime() < WAIT_MS) return { ok: false, codigo: "espera" };
  return { ok: true, watch: await watchAccount(accountId) };
}

export type TestNowResult = { ok: true; sent: TestResult } | { ok: false; codigo: "espera" };

export async function testAlertsNow(accountId: string): Promise<TestNowResult> {
  const before = lastTest.get(accountId) ?? 0;
  if (Date.now() - before < WAIT_MS) return { ok: false, codigo: "espera" };
  lastTest.set(accountId, Date.now());
  return { ok: true, sent: await sendTest(accountId) };
}
