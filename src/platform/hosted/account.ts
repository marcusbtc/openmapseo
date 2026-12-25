import "server-only";

import { PRICE_NAMES } from "@/features/account-api/price-names";
import { logError } from "@/platform/observability/errors";

import { hostedAddress } from "./address";
import { ACCOUNT, readConnection, readRow, readServices, writeRow } from "./connection";
import { askHosted, isRecord, type HostedAnswer } from "./request";
import { holdHostedState, hostedState, NO_READING, NOT_CONNECTED, type HostedAccount, type HostedDiscount, type HostedProblem, type HostedRate, type HostedReading, type HostedState } from "./state";

const ACCOUNT_IS_FRESH_MS = 30_000;
const ROWS_ARE_FRESH_MS = 10_000;
const ACCOUNT_TIMEOUT_MS = 15_000;
const WAIT_FOR_ACCOUNT_MS = 2_500;
const PAUSE_AFTER_FAILURE_MS = 60_000;

type Reading = { rowsAt: number; triedAt: number; account?: Promise<HostedAnswer> };

const READING = Symbol.for("openmapseo.hosted-reading");
const reading = ((globalThis as { [READING]?: Reading })[READING] ??= { rowsAt: 0, triedAt: 0 });

const ITEM_NAMED = new Map(Object.entries(PRICE_NAMES).map(([item, name]) => [name as string, item]));

const textOf = (value: unknown) => (typeof value === "string" ? value : "");
const amountOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

function ratesOf(value: unknown): Record<string, HostedRate> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, price]) => {
      const item = ITEM_NAMED.get(name);
      return item && isRecord(price) ? [[item, { credits: amountOf(price.credits), units: Math.max(1, amountOf(price.units)) }]] : [];
    }),
  );
}

function discountOf(value: unknown): HostedDiscount | null {
  return isRecord(value) && amountOf(value.percent) > 0 ? { percent: amountOf(value.percent), until: textOf(value.until) } : null;
}

function buyUrlOf(value: unknown): string {
  const base = hostedAddress();
  const given = textOf(value);
  return given.startsWith(`${base}/`) ? given : `${base}/app/purchase`;
}

export function readingOf(body: Record<string, unknown>, now = Date.now()): HostedReading {
  const account: HostedAccount = { name: textOf(body.name), email: textOf(body.email) || null, active: body.active === true, buyUrl: buyUrlOf(body.buy_credits_url) };
  return { account, balance: amountOf(body.balance), rates: ratesOf(body.prices), discount: discountOf(body.discount), readAt: now, problem: null };
}

function savedReading(row: Record<string, unknown> | undefined): HostedReading {
  return row && isRecord(row.account) ? { ...NO_READING, ...(row as Partial<HostedReading>) } : NO_READING;
}

export async function loadHostedState(): Promise<HostedState> {
  const stored = await readConnection();
  const [services, saved] = stored ? await Promise.all([readServices(), readRow(ACCOUNT)]) : [null, null];
  const state: HostedState = stored ? { ...savedReading(saved?.value), link: stored.connection.ended ? "ended" : "on", services: services ?? [] } : NOT_CONNECTED;
  holdHostedState(state);
  reading.rowsAt = Date.now();
  return state;
}

export async function currentHostedState(): Promise<HostedState> {
  return Date.now() - reading.rowsAt > ROWS_ARE_FRESH_MS ? loadHostedState() : hostedState();
}

export async function changeReading(change: Partial<HostedReading>): Promise<void> {
  const next = { ...hostedState(), ...change };
  if (next.link === "off") return;
  holdHostedState(next);
  const { account, balance, rates, discount, readAt, problem } = next;
  await writeRow(ACCOUNT, { account, balance, rates, discount, readAt, problem } satisfies HostedReading).catch((error: unknown) => logError(error, { metodo: "SAVE", rota: ACCOUNT, tipo: "hosted" }));
}

export async function noteProblem(kind: HostedProblem["kind"], credits?: number): Promise<void> {
  await changeReading({ problem: { kind, at: Date.now(), ...(credits === undefined ? {} : { credits }) } });
}

async function ask(): Promise<HostedAnswer> {
  const answer = await askHosted("account", { timeoutMs: ACCOUNT_TIMEOUT_MS });
  reading.triedAt = answer.ok ? 0 : Date.now();
  if (answer.ok) await changeReading({ ...readingOf(answer.body), problem: hostedState().problem });
  return answer;
}

export function readHostedAccount(): Promise<HostedAnswer> {
  reading.account ??= ask().finally(() => {
    reading.account = undefined;
  });
  return reading.account;
}

export async function refreshHostedAccount(): Promise<HostedState["link"]> {
  const { link } = await currentHostedState();
  if (link === "on") await readHostedAccount();
  return hostedState().link;
}

export async function freshHostedState(): Promise<HostedState> {
  const state = await currentHostedState();
  const now = Date.now();
  if (state.link !== "on" || now - state.readAt < ACCOUNT_IS_FRESH_MS || now - reading.triedAt < PAUSE_AFTER_FAILURE_MS) return state;
  await Promise.race([readHostedAccount(), new Promise((resolve) => setTimeout(resolve, WAIT_FOR_ACCOUNT_MS))]).catch(() => undefined);
  return hostedState();
}
