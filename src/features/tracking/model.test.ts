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
  type ScheduleDeps,
  type GridHistoryPoint,
  type RunResult,
} from "./model";

const D = (iso: string) => new Date(iso);

describe("addPeriod", () => {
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

describe("nextAfter", () => {
  it("keeps the marked weekday", () => {
    const marked = D("2026-12-01T09:00:00Z");
    assert.equal(nextAfter(marked, "semanal", D("2026-12-01T09:30:00Z")).toISOString(), "2026-12-08T09:00:00.000Z");
  });
  it("a stopped server jumps straight to the next future date", () => {
    const marked = D("2026-10-01T09:00:00Z");
    const now = D("2026-12-13T00:00:00Z");
    const next = nextAfter(marked, "semanal", now);
    assert.ok(next > now);
    assert.ok(next.getTime() - now.getTime() <= 7 * 86_400_000);
    assert.equal(next.getUTCDay(), marked.getUTCDay());
  });
});

describe("runKey", () => {
  it("passes the reading key rule and is the same for the same date", () => {
    const a = runKey("cmabc123xyz0000def456ghij", D("2026-12-13T10:00:00Z"));
    assert.match(a, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(a, runKey("cmabc123xyz0000def456ghij", D("2026-12-13T10:00:00Z")));
    assert.notEqual(a, runKey("cmabc123xyz0000def456ghij", D("2026-12-20T10:00:00Z")));
  });
});

describe("readChoice", () => {
  it("accepts only the frequencies and off", () => {
    assert.equal(readChoice("semanal"), "semanal");
    assert.equal(readChoice("desligado"), "desligado");
    assert.equal(readChoice("diario"), null);
    assert.equal(readChoice(undefined), null);
  });
});

function item(partial: Partial<Scheduled> = {}): Scheduled {
  return { id: "a1", accountId: "c1", profileId: "p1", type: "saude", frequency: "semanal", keyword: "", size: 0, day: null, nextAt: D("2026-12-13T09:00:00Z"), ...partial };
}

function fake(list: Scheduled[], result: (i: Scheduled) => RunResult | Promise<RunResult>, now = D("2026-12-13T10:00:00Z")) {
  const markedItems = new Map(list.map((i) => [i.id, i.nextAt.getTime()]));
  const entries: Array<{ id: string; status: string; day: number; nextAt: Date }> = [];
  const claimed = new Set<string>();
  const keys: string[] = [];
  const deps: ScheduleDeps = {
    now: () => now,
    overdue: async () => list,
    async claim({ id, nextAt }) {
      if (claimed.has(id) || markedItems.get(id) !== nextAt.getTime()) return false;
      claimed.add(id);
      return true;
    },
    async run(i, key) {
      keys.push(key);
      return result(i);
    },
    async finish({ id }, { status, day, nextAt }) {
      entries.push({ id, status, day, nextAt });
      markedItems.set(id, nextAt.getTime());
      claimed.delete(id);
    },
  };
  return { deps, markedItems, entries, keys };
}

describe("a monthly reading on day 31", () => {
  it("goes back to day 31 after a shorter month", () => {
    const dates = ["2027-01-31T08:00:00Z"];
    for (let month = 0; month < 3; month += 1) dates.push(nextAfter(D(dates[month]), "mensal", D(dates[month]), 31).toISOString());
    assert.deepEqual(dates.slice(1), ["2027-02-28T08:00:00.000Z", "2027-03-31T08:00:00.000Z", "2027-04-30T08:00:00.000Z"]);
  });

  it("does not skip February when the reading was tried again on February 1", () => {
    assert.equal(nextAfter(D("2027-02-01T08:00:00Z"), "mensal", D("2027-02-01T08:30:00Z"), 31).toISOString(), "2027-02-28T08:00:00.000Z");
  });

  it("keeps the day after a retry, and learns it from the date when the row has none", async () => {
    const f = fake([item({ id: "retried", frequency: "mensal", day: 12 }), item({ id: "old", frequency: "mensal" })], () => ({ ok: true }));
    await runDue(f.deps);
    assert.deepEqual(f.entries.map(({ id, day, nextAt }) => [id, day, nextAt.toISOString()]), [
      ["retried", 12, "2027-01-12T09:00:00.000Z"],
      ["old", 13, "2027-01-13T09:00:00.000Z"],
    ]);
  });
});

describe("runDue", () => {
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
    const f = fake([item()], () => ({ ok: false, code: "saldo", retry: true }), now);
    const r = await runDue(f.deps);
    assert.deepEqual(r.failures, [{ id: "a1", codigo: "saldo" }]);
    assert.equal(f.entries[0].nextAt.getTime(), now.getTime() + RETRY_WAIT_MS);
  });

  it("a failure that does not pass waits for the next normal date", async () => {
    const f = fake([item({ frequency: "mensal" })], () => ({ ok: false, code: "sem_perfil", retry: false }));
    await runDue(f.deps);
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

describe("gridChange", () => {
  const p = (day: number, nearbyAverage: number, inTop3: number, size = 7): GridHistoryPoint => ({
    readAt: D(`2026-12-${String(day).padStart(2, "0")}T10:00:00Z`),
    source: "real",
    size,
    average: nearbyAverage + 2,
    nearAverage: nearbyAverage,
    inTop3,
    inTop20: 40,
    total: size * size,
  });
  it("a lower nearby average is a positive improvement", () => {
    assert.deepEqual(gridChange([p(1, 8, 5), p(8, 6.5, 9)]), { nearbyAverage: 1.5, inTop3: 4 });
  });
  it("compares only readings with the same grid size", () => {
    assert.deepEqual(gridChange([p(1, 12, 1, 5), p(8, 8, 3), p(15, 7, 4)]), { nearbyAverage: 1, inTop3: 1 });
  });
  it("a single reading has no change", () => {
    assert.equal(gridChange([p(1, 8, 5)]), null);
  });
});
