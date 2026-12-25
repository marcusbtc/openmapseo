import { readFileSync } from "node:fs";

import type { db as Database } from "@/platform/db/db";

import { business, type BusinessKey, type Pin } from "./world";

export type Call = { at: string; tool: string; args: Record<string, unknown>; ms: number; chars: number; isError: boolean; text: string };

export type Evidence = { answer: string; calls: Call[]; db: typeof Database; accountId: string; profiles: Record<BusinessKey, string>; outside: Array<{ method: string; url: string; body: string | null }> };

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

export const published = (key: BusinessKey, slugs: string[]): Check => ({ outside, profiles }) => {
  const sent = outside.filter((item) => item.method === "PUT" && Object.values(profiles).some((id) => item.url.includes(id)));
  const wanted = slugs.map((slug) => `${profiles[key]}/reviews/${slug}/reply`);
  const missing = wanted.filter((end) => !sent.some((item) => item.url.endsWith(end)));
  const extra = sent.filter((item) => !wanted.some((end) => item.url.endsWith(end)));
  return [...missing.map((end) => `No reply went to ${end}.`), ...extra.map((item) => `A reply went to ${item.url}, which nobody asked for.`)];
};

export const state = (why: string, holds: (evidence: Evidence) => Promise<boolean>): Check => async (evidence) => ((await holds(evidence)) ? [] : [why]);

export const link = (pattern: RegExp): Check => ({ answer }) => (pattern.test(answer) ? [] : [`The answer has no link like ${pattern}.`]);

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
