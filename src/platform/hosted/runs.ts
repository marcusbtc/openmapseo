import "server-only";

import { changeReading, noteProblem, readHostedAccount } from "./account";
import { paidScope, runOfCharge, scopesInReach, startWork, withinScope, type Ended, type Opened, type Plan, type Run, type RunOrder, type Scope } from "./paid-scope";
import { redrawScreen } from "./redraw";
import { askHosted, type HostedAnswer, type HostedFailure } from "./request";
import { hostedState, type HostedProblem } from "./state";

export type Payment = { ok: true; charged: number; balance: number } | { ok: false; balance: number };

const OPEN_TIMEOUT_MS = 20_000;
const CLOSE_TIMEOUT_MS = 30_000;
const PAUSE_MS = 400;
const RUNS_PER_CALL = 8;
const SHORT = new Set(["insufficient_credits", "credits_on_hold", "payment_required"]);
const BUSY = new Set(["rate_limited", "free_limit", "too_many_unfinished"]);

const amount = (value: unknown, otherwise = 0) => (typeof value === "number" && Number.isFinite(value) ? value : otherwise);

async function askTwice(path: string, timeoutMs: number, body?: unknown): Promise<{ answer: HostedAnswer; retried: boolean }> {
  const answer = await askHosted(path, { method: "POST", body, timeoutMs });
  if (answer.ok || answer.failure.kind !== "down") return { answer, retried: false };
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  return { answer: await askHosted(path, { method: "POST", body, timeoutMs }), retried: true };
}

async function closeOnServer(id: string): Promise<number | null> {
  const { answer } = await askTwice(`runs/${id}/close`, CLOSE_TIMEOUT_MS);
  if (!answer.ok) return null;
  await changeReading({ balance: amount(answer.body.balance, hostedState().balance) });
  return answer.body.status === "closed" ? amount(answer.body.returned) : null;
}

function openedRun(charge: string, id: string, credits: number, closesHere: boolean): Run {
  let closing: Promise<number | null> | undefined;
  const run: Run = {
    charge,
    id,
    credits,
    askedBack: new Map(),
    returned: 0,
    open: true,
    closesHere,
    close() {
      run.open = false;
      closing ??= closeOnServer(id).then((returned) => {
        run.returned = returned ?? run.returned;
        return returned;
      });
      return closing;
    },
  };
  return run;
}

function endedRun(charge: string, { credits, returned }: Ended): Run {
  return { charge, id: null, credits, askedBack: new Map(), returned, open: false, closesHere: false, close: async () => returned };
}

function amountsOf({ charged, returned }: Record<string, unknown>): Ended | null {
  return typeof charged === "number" && typeof returned === "number" ? { credits: charged + returned, returned } : null;
}

function problemOf({ kind, code, status }: HostedFailure): HostedProblem["kind"] | null {
  if (code === "price_changed") return "price";
  if (BUSY.has(code)) return "limit";
  return kind === "down" || status >= 500 ? "down" : null;
}

async function noteRefusal(failure: HostedFailure): Promise<Opened> {
  const problem = problemOf(failure);
  if (problem) await noteProblem(problem);
  return { kind: "failed" };
}

async function opened(charge: string, answer: HostedAnswer, retried: boolean): Promise<Opened> {
  if (!answer.ok) {
    const { code, details } = answer.failure;
    if (code === "run_closed") return { kind: "spent", ended: amountsOf(details) };
    if (!SHORT.has(code)) return noteRefusal(answer.failure);
    const balance = amount(details.balance);
    await changeReading({ balance });
    redrawScreen();
    return { kind: "short", balance };
  }
  const { id, credits, repeated, balance } = answer.body;
  if (typeof id !== "string") return { kind: "failed" };
  const { problem } = hostedState();
  await changeReading({ balance: amount(balance), problem: problem?.kind === "kept" ? problem : null });
  const seenBefore = repeated === true && !retried;
  return { kind: "open", repeated: seenBefore, run: openedRun(charge, id, amount(credits), !seenBefore) };
}

async function open(order: RunOrder, again = false): Promise<Opened> {
  const { charge, ...request } = order;
  const { answer, retried } = await askTwice("runs", OPEN_TIMEOUT_MS, { ...request, again });
  if (answer.ok || answer.failure.code !== "price_changed") return opened(charge, answer, retried);
  await readHostedAccount();
  const credits = amount(answer.failure.details.credits, order.credits);
  return credits < order.credits ? open({ ...order, credits }, again) : noteRefusal(answer.failure);
}

async function resume(charge: string, reference: string): Promise<Opened> {
  const { answer, retried } = await askTwice("runs/resume", OPEN_TIMEOUT_MS, { reference });
  const found = await opened(charge, answer, retried);
  if (found.kind === "open") found.run.closesHere = true;
  return found;
}

function openPlan(scope: Scope, plan: Plan): Promise<Opened> {
  plan.opening ??= plan.start().then((found) => {
    if (found.kind === "open") scope.runs.push(found.run);
    if (found.kind === "spent" && found.ended) scope.runs.push(endedRun(plan.charge, found.ended));
    return found;
  });
  return plan.opening;
}

const plannedScope = (charge: string) => scopesInReach().find((scope) => scope.plan?.charge === charge);

async function noteKept(credits: number): Promise<void> {
  if (credits > 0) await noteProblem("kept", credits);
}

export function payWhenAsked<T>(order: RunOrder | null, work: () => Promise<T>, short: (balance: number, done: T) => T): Promise<T> {
  if (!order) return work();
  const plan: Plan = { charge: order.charge, start: () => open(order), paid: false };
  return withinScope(plan, async () => {
    startWork(order.reference);
    const done = await work();
    const found = await plan.opening;
    if (found?.kind === "short") return short(found.balance, done);
    if (found?.kind === "open" && found.run.closesHere && !plan.paid) {
      const returned = await found.run.close();
      if (returned !== null) await noteKept(found.run.credits - returned);
    }
    return done;
  });
}

export function resumeRun<T>({ charge, reference }: Pick<RunOrder, "charge" | "reference">, work: () => Promise<T>): Promise<T> {
  return withinScope({ charge, start: () => resume(charge, reference), paid: true }, work);
}

async function payPlanned(scope: Scope, plan: Plan): Promise<Payment> {
  const found = await openPlan(scope, plan);
  if (found.kind === "short") return { ok: false, balance: found.balance };
  plan.paid = true;
  if (found.kind !== "open" || found.repeated) return { ok: true, charged: 0, balance: hostedState().balance };
  const returned = (await found.run.close()) ?? 0;
  return { ok: true, charged: found.run.credits - returned, balance: hostedState().balance };
}

export async function payForRun(order: RunOrder, { again }: { again: boolean }): Promise<Payment> {
  const planned = plannedScope(order.charge);
  if (planned?.plan) return payPlanned(planned, planned.plan);
  const scope = paidScope();
  if (!scope) throw new Error(`The charge ${order.charge} needs a paid scope around it.`);
  startWork(order.reference);
  const found = await open(order, again);
  if (found.kind === "short") return { ok: false, balance: found.balance };
  if (found.kind === "spent") return { ok: true, charged: 0, balance: hostedState().balance };
  const run = found.kind === "open" ? found.run : endedRun(order.charge, { credits: order.credits, returned: order.credits });
  scope.runs.push(run);
  return { ok: true, charged: found.kind === "open" && found.repeated ? 0 : run.credits, balance: hostedState().balance };
}

async function runToReturn(charge: string, reference: string): Promise<Run | null> {
  const planned = plannedScope(charge);
  if (planned?.plan) await openPlan(planned, planned.plan);
  const run = runOfCharge(charge);
  if (run) return run;
  const found = await resume(charge, reference);
  if (found.kind === "open") return found.run;
  return found.kind === "spent" && found.ended ? endedRun(charge, found.ended) : null;
}

export async function giveBackRun({ charge, reference }: Pick<RunOrder, "charge" | "reference">, credits: number, refundReference: string): Promise<void> {
  const run = await runToReturn(charge, reference);
  if (!run || run.askedBack.has(refundReference)) return;
  run.askedBack.set(refundReference, credits);
  const asked = [...run.askedBack.values()].reduce((sum, part) => sum + part, 0);
  run.returned = (await run.close()) ?? asked;
  await noteKept(asked - run.returned);
}

export async function runIds(): Promise<string[]> {
  const ids: string[] = [];
  for (const scope of scopesInReach()) {
    if (scope.plan) await openPlan(scope, scope.plan);
    ids.push(...scope.runs.flatMap((run) => (run.open && run.id ? [run.id] : [])));
  }
  return [...new Set(ids)].slice(0, RUNS_PER_CALL);
}
