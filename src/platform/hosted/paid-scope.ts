import { AsyncLocalStorage } from "node:async_hooks";

export type RunOrder = { charge: string; reference: string; item: string; purpose: string | null; quantity: number; credits: number };
export type Run = { charge: string; id: string | null; credits: number; askedBack: Map<string, number>; returned: number; open: boolean; closesHere: boolean; close: () => Promise<number | null> };
export type Ended = { credits: number; returned: number };
export type Opened = { kind: "open"; run: Run; repeated: boolean } | { kind: "spent"; ended: Ended | null } | { kind: "short"; balance: number } | { kind: "failed" };
export type Plan = { charge: string; start: () => Promise<Opened>; paid: boolean; opening?: Promise<Opened> };
export type Scope = { parent: Scope | null; runs: Run[]; plan: Plan | null };

const SCOPES = Symbol.for("openmapseo.paid-scopes");
const scopes = ((globalThis as { [SCOPES]?: AsyncLocalStorage<Scope> })[SCOPES] ??= new AsyncLocalStorage<Scope>());

export function paidScope(): Scope | null {
  return scopes.getStore() ?? null;
}

export function scopesInReach(): Scope[] {
  const found: Scope[] = [];
  for (let scope = paidScope(); scope; scope = scope.parent) found.push(scope);
  return found;
}

export function runOfCharge(charge: string): Run | null {
  for (const scope of scopesInReach()) {
    const run = scope.runs.findLast((candidate) => candidate.charge === charge);
    if (run) return run;
  }
  return null;
}

export function keepRunOpen(charge: string): void {
  const run = runOfCharge(charge);
  if (run) run.closesHere = false;
}

export async function withinScope<T>(plan: Plan | null, work: () => Promise<T>): Promise<T> {
  const scope: Scope = { parent: paidScope(), runs: [], plan };
  try {
    return await scopes.run(scope, work);
  } finally {
    await Promise.all(scope.runs.filter((run) => run.closesHere).map((run) => run.close()));
  }
}

export function inPaidScope<T>(work: () => Promise<T>): Promise<T> {
  return withinScope(null, work);
}
