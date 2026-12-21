import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  runKey,
  RETRY_WAIT_MS,
  readChoice,
  gridChange,
  nextAfter,
  runDue,
  addPeriod,
  type Scheduled,
  type DepsAgenda,
  type GridHistoryPoint,
  type RunResult,
} from "./model";

const D = (iso: string) => new Date(iso);

describe("somarPeriodo", () => {
  it("a week adds 7 days", () => {
    assert.equal(addPeriod(D("2026-12-13T10:00:00Z"), "semanal").toISOString(), "2026-12-20T10:00:00.000Z");
  });
  it("a month goes to the same day of the next month, rolling the year", () => {
    assert.equal(addPeriod(D("2026-12-13T10:00:00Z"), "mensal").toISOString(), "2027-01-13T10:00:00.000Z");
  });
  it("day 31 becomes the last day of a shorter month", () => {
    assert.equal(addPeriod(D("2027-01-31T08:00:00Z"), "mensal").toISOString(), "2027-02-28T08:00:00.000Z");
    assert.equal(addPeriod(D("2028-01-31T08:00:00Z"), "mensal").toISOString(), "2028-02-29T08:00:00.000Z");
  });
});

describe("proximaDepois", () => {
  it("keeps the marked weekday", () => {
    const marked = D("2026-12-01T09:00:00Z");
    assert.equal(nextAfter(marked, "semanal", D("2026-12-01T09:30:00Z")).toISOString(), "2026-12-08T09:00:00.000Z");
  });
  it("a stopped server jumps straight to the next future date", () => {
    const marked = D("2026-10-01T09:00:00Z");
    const now = D("2026-12-13T00:00:00Z");
    const proxima = nextAfter(marked, "semanal", now);
    assert.ok(proxima > now);
    assert.ok(proxima.getTime() - now.getTime() <= 7 * 86_400_000);
    assert.equal(proxima.getUTCDay(), marked.getUTCDay());
  });
});

describe("chaveDaExecucao", () => {
  it("passes the reading key rule and is the same for the same date", () => {
    const a = runKey("cmabc123xyz0000def456ghij", D("2026-12-13T10:00:00Z"));
    assert.match(a, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(a, runKey("cmabc123xyz0000def456ghij", D("2026-12-13T10:00:00Z")));
    assert.notEqual(a, runKey("cmabc123xyz0000def456ghij", D("2026-12-20T10:00:00Z")));
  });
});

describe("lerEscolha", () => {
  it("accepts only the frequencies and off", () => {
    assert.equal(readChoice("semanal"), "semanal");
    assert.equal(readChoice("desligado"), "desligado");
    assert.equal(readChoice("diario"), null);
    assert.equal(readChoice(undefined), null);
  });
});

function item(partial: Partial<Scheduled> = {}): Scheduled {
  return { id: "a1", accountId: "c1", perfilId: "p1", tipo: "saude", frequencia: "semanal", palavra: "", tamanho: 0, proximaEm: D("2026-12-13T09:00:00Z"), ...partial };
}

function fake(list: Scheduled[], result: (i: Scheduled) => RunResult | Promise<RunResult>, now = D("2026-12-13T10:00:00Z")) {
  const markedItems = new Map(list.map((i) => [i.id, i.proximaEm.getTime()]));
  const entries: Array<{ id: string; status: string; proximaEm?: Date }> = [];
  const keys: string[] = [];
  const deps: DepsAgenda = {
    agora: () => now,
    overdue: async () => list,
    async reservar(id, de, para) {
      if (markedItems.get(id) !== de.getTime()) return false;
      markedItems.set(id, para.getTime());
      return true;
    },
    async run(i, key) {
      keys.push(key);
      return result(i);
    },
    async registrar(id, r) {
      entries.push({ id, status: r.status, proximaEm: r.proximaEm });
      if (r.proximaEm) markedItems.set(id, r.proximaEm.getTime());
    },
  };
  return { deps, markedItems, entries, keys };
}

describe("rodarVencidos", () => {
  it("runs, records ok and sets next week", async () => {
    const f = fake([item()], () => ({ ok: true }));
    const r = await runDue(f.deps);
    assert.deepEqual({ ran: r.ran, ok: r.ok }, { ran: 1, ok: 1 });
    assert.equal(f.entries[0].status, "ok");
    assert.equal(new Date(f.markedItems.get("a1")!).toISOString(), "2026-12-20T09:00:00.000Z");
  });

  it("two runs at the same time: only one takes the item", async () => {
    const f = fake([item()], () => ({ ok: true }));
    const [a, b] = await Promise.all([runDue(f.deps), runDue(f.deps)]);
    assert.equal(a.ran + b.ran, 1);
    assert.equal(f.keys.length, 1);
  });

  it("a transient failure retries in a day", async () => {
    const now = D("2026-12-13T10:00:00Z");
    const f = fake([item()], () => ({ ok: false, codigo: "saldo", retry: true }), now);
    const r = await runDue(f.deps);
    assert.deepEqual(r.failures, [{ id: "a1", codigo: "saldo" }]);
    assert.equal(f.entries[0].proximaEm?.getTime(), now.getTime() + RETRY_WAIT_MS);
  });

  it("a failure that does not pass waits for the next normal date", async () => {
    const f = fake([item({ frequencia: "mensal" })], () => ({ ok: false, codigo: "sem_perfil", retry: false }));
    await runDue(f.deps);
    assert.equal(f.entries[0].proximaEm, undefined);
    assert.equal(new Date(f.markedItems.get("a1")!).toISOString(), "2027-01-13T09:00:00.000Z");
  });

  it("a thrown error does not stop the others", async () => {
    const f = fake([item({ id: "a1" }), item({ id: "a2" })], (i) => {
      if (i.id === "a1") throw new Error("boom");
      return { ok: true };
    });
    const r = await runDue(f.deps);
    assert.equal(r.ok, 1);
    assert.deepEqual(r.failures, [{ id: "a1", codigo: "erro" }]);
  });

  it("runs several items at once without passing the concurrency limit", async () => {
    const list = Array.from({ length: 9 }, (_, i) => item({ id: `a${i}` }));
    let running = 0;
    let peak = 0;
    const f = fake(list, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise<void>((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return { ok: true };
    });
    const r = await runDue(f.deps, 20, 3);
    assert.deepEqual({ ran: r.ran, ok: r.ok }, { ran: 9, ok: 9 });
    assert.equal(peak, 3);
    assert.equal(new Set(f.keys).size, 9);
  });
});

describe("mudancaGrade", () => {
  const p = (day: number, nearbyAverage: number, noTopo3: number, size = 7): GridHistoryPoint => ({
    readAt: D(`2026-12-${String(day).padStart(2, "0")}T10:00:00Z`),
    source: "real",
    size,
    average: nearbyAverage + 2,
    nearAverage: nearbyAverage,
    inTop3: noTopo3,
    inTop20: 40,
    total: size * size,
  });
  it("a lower nearby average is a positive improvement", () => {
    assert.deepEqual(gridChange([p(1, 8, 5), p(8, 6.5, 9)]), { nearbyAverage: 1.5, noTopo3: 4 });
  });
  it("compares only readings with the same grid size", () => {
    assert.deepEqual(gridChange([p(1, 12, 1, 5), p(8, 8, 3), p(15, 7, 4)]), { nearbyAverage: 1, noTopo3: 1 });
  });
  it("a single reading has no change", () => {
    assert.equal(gridChange([p(1, 8, 5)]), null);
  });
});
