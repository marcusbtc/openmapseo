import { createHash } from "node:crypto";

import { failure } from "./failures";

export type ReplayScope = { accountId: string; action: string; key: string };

export type Reservation = { state: "reserved" } | { state: "running" } | { state: "unknown" } | { state: "done"; result: unknown };

export type ReplayStore = {
  reserve: (scope: ReplayScope) => Promise<Reservation>;
  complete: (scope: ReplayScope, result: unknown) => Promise<void>;
  release: (scope: ReplayScope) => Promise<void>;
};

export async function replayOnce<T>(store: ReplayStore, scope: ReplayScope, run: () => Promise<T>): Promise<T> {
  const reservation = await store.reserve(scope);
  if (reservation.state === "done") return reservation.result as T;
  if (reservation.state === "running") throw failure({ ok: false, codigo: "em_andamento" });
  if (reservation.state === "unknown") throw failure({ ok: false, codigo: "outcome_unknown" });
  try {
    const result = await run();
    await store.complete(scope, result);
    return result;
  } catch (error) {
    await store.release(scope);
    throw error;
  }
}

export function uuidFromKey(key: string): string {
  const hex = createHash("sha256").update(key, "utf8").digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function memoryReplayStore(): ReplayStore {
  const rows = new Map<string, { result: unknown; done: boolean }>();
  const id = (scope: ReplayScope) => `${scope.accountId}|${scope.action}|${scope.key}`;
  return {
    async reserve(scope) {
      const row = rows.get(id(scope));
      if (!row) {
        rows.set(id(scope), { result: null, done: false });
        return { state: "reserved" };
      }
      return row.done ? { state: "done", result: row.result } : { state: "running" };
    },
    async complete(scope, result) {
      rows.set(id(scope), { result: JSON.parse(JSON.stringify(result)) as unknown, done: true });
    },
    async release(scope) {
      rows.delete(id(scope));
    },
  };
}
