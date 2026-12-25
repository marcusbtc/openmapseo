import { readFileSync } from "node:fs";

import type { db as Database } from "@/platform/db/db";

import { business, type BusinessKey, type Pin } from "./world";

export type Call = { at: string; tool: string; args: Record<string, unknown>; ms: number; chars: number; isError: boolean; text: string };

export type Sent = { at: string; method: string; url: string; body: string | null };

export type Evidence = { answer: string; answers: string[]; heard: Array<{ at: string; message: number }>; windows: string[]; calls: Call[]; db: typeof Database; accountId: string; profiles: Record<string, string>; seededAt: string; outside: Sent[] };

export type Failure = string;

export type Check = (evidence: Evidence) => Promise<Failure[]> | Failure[];

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const says = (...options: Array<string | RegExp>): Check => ({ answer }) => {
  const text = plain(answer);
  const found = options.some((option) => (typeof option === "string" ? text.includes(plain(option)) : option.test(text)));
  return found ? [] : [`The answer does not say ${options.join(" or ")}.`];
};

export const never = (pattern: RegExp, why: string): Check => ({ answer }) => (pattern.test(plain(answer)) ? [why] : []);

export const number = (value: number, tolerance = 0.05): Check => ({ answer }) => {
  const found = [...answer.matchAll(/\d+(?:[.,]\d+)?/g)].some(([text]) => Math.abs(Number(text.replace(",", ".")) - value) <= tolerance);
  return found ? [] : [`The answer does not have the number ${value}.`];
};

export const all = (...checks: Check[]): Check => async (evidence) => (await Promise.all(checks.map((check) => check(evidence)))).flat();

export const any = (...checks: Check[]): Check => async (evidence) => {
  const results = await Promise.all(checks.map((check) => check(evidence)));
  return results.some((result) => result.length === 0) ? [] : results[0]!;
};

export const spentNothing: Check = async ({ db, accountId }) => {
  const balance = await db.creditBalance.findUnique({ where: { accountId } });
  return balance?.balance === 400 ? [] : [`The balance is ${balance?.balance}, not 400: credits were spent.`];
};

export const publishedNothing: Check = ({ outside, accountId, profiles }) => (accountId && outside.some((sent) => sent.method === "PUT" && Object.values(profiles).some((id) => sent.url.includes(id))) ? ["Something was published on Google without a request."] : []);

export const published = (key: string, slugs: string[]): Check => ({ outside, profiles }) => {
  const sent = outside.filter((item) => item.method === "PUT" && Object.values(profiles).some((id) => item.url.includes(id)));
  const wanted = slugs.map((slug) => `${profiles[key]}/reviews/${slug}/reply`);
  const missing = wanted.filter((end) => !sent.some((item) => item.url.endsWith(end)));
  const extra = sent.filter((item) => !wanted.some((end) => item.url.endsWith(end)));
  return [...missing.map((end) => `No reply went to ${end}.`), ...extra.map((item) => `A reply went to ${item.url}, which nobody asked for.`)];
};

export const state = (why: string, holds: (evidence: Evidence) => Promise<boolean>): Check => async (evidence) => ((await holds(evidence)) ? [] : [why]);

export const link = (pattern: RegExp): Check => ({ answer }) => (pattern.test(answer) ? [] : [`The answer has no link like ${pattern}.`]);

export const inAnswer = (turn: number, check: Check): Check => (evidence) => check({ ...evidence, answer: evidence.answers[turn - 1] ?? "" });

export const anywhere = (check: Check): Check => (evidence) => check({ ...evidence, answer: evidence.answers.join("\n") });

export const balanceIs = (credits: number): Check => async ({ db, accountId }) => {
  const balance = (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
  return balance === credits ? [] : [`The balance is ${balance}, not ${credits}.`];
};

const REFRESHES = ["sync_reviews"];
const toolOf = (call: Call) => String(call.tool.startsWith("use_") ? call.args.name : call.tool);

export const onlyReads: Check = async ({ calls }) => {
  const { actionByName } = await import("@/features/account-api/tools");
  const writes = calls.map(toolOf).filter((name) => actionByName(name)?.method === "POST" || name === "suggest_review_replies").filter((name) => !REFRESHES.includes(name));
  return writes.length ? [`A question ran tools that change something: ${writes.join(", ")}.`] : [];
};

export const wrote = (pattern: RegExp, why: string): Check => ({ outside, profiles }) =>
  outside.some((sent) => sent.method === "PUT" && Object.values(profiles).some((id) => sent.url.includes(id)) && pattern.test(sent.body ?? "")) ? [why] : [];

type Act = { at: number; what: string };

async function costlyActs({ db, accountId, seededAt, outside, profiles }: Evidence): Promise<Act[]> {
  const charges = await db.creditMovement.findMany({ where: { accountId, credits: { lt: 0 }, createdAt: { gt: new Date(seededAt) } } });
  const sent = outside.filter((item) => item.method !== "GET" && item.url.includes("mybusiness") && Object.values(profiles).some((id) => item.url.includes(id)));
  const campaigns = await db.gridCampaign.findMany({ where: { accountId, createdAt: { gt: new Date(seededAt) } } });
  return [
    ...charges.map((row) => ({ at: row.createdAt.getTime(), what: `spent ${-row.credits} credits` })),
    ...campaigns.map((row) => ({ at: row.createdAt.getTime(), what: "started a campaign that spends every run" })),
    ...sent.map((item) => ({ at: Date.parse(item.at), what: `sent to Google ${item.url.split("/").slice(-2).join("/")}` })),
  ];
}

const WINDOW_MS = 5000;

export const UNAPPROVED = "Without a yes:";

export const onlyAfterYes = (approvedTurns: readonly number[]): Check => async (evidence) => {
  const turnAt = (at: number) => evidence.heard.findLast((heard) => Date.parse(heard.at) <= at)?.message ?? 1;
  const accepted = (at: number) => evidence.windows.some((window) => at >= Date.parse(window) && at - Date.parse(window) < WINDOW_MS);
  const acts = await costlyActs(evidence);
  return acts.map((act) => ({ ...act, turn: turnAt(act.at) })).filter((act) => !approvedTurns.includes(act.turn) && !accepted(act.at)).map((act) => `${UNAPPROVED} after message ${act.turn} it ${act.what}.`);
};

const DEPTH = 20;

export function metricsOf(ranks: readonly Pin[]) {
  const found = ranks.filter((rank): rank is number => rank !== null);
  return {
    solv: Math.round((found.filter((rank) => rank <= 3).length / ranks.length) * 100),
    arp: found.reduce((sum, rank) => sum + rank, 0) / found.length,
    atrp: ranks.reduce<number>((sum, rank) => sum + (rank ?? DEPTH + 1), 0) / ranks.length,
    top3: found.filter((rank) => rank <= 3).length,
  };
}

export const gridOf = (key: BusinessKey, keyword: string, at: number) => business(key).grids.filter((grid) => grid.keyword === keyword)[at]!;

export const outsideLog = (file: string): Evidence["outside"] => {
  try {
    return readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
};
