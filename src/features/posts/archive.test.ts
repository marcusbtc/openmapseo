import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { storeScheduleIn, readScheduleFrom } from "./archive";
import { sampleSchedule, dayOf } from "./model";

const today = dayOf("2026-11-29");
assert.ok(today);
const dir = await mkdtemp(path.join(tmpdir(), "openmapseo-posts-"));

after(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("schedule file", () => {
  it("stores and reads the same schedule, and rejects an account with a slash", async () => {
    const schedule = sampleSchedule(today);
    assert.equal((await readScheduleFrom(dir, "conta1234abcd")).ok, false);
    await storeScheduleIn(dir, "conta1234abcd", schedule);
    const read = await readScheduleFrom(dir, "conta1234abcd");
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.equal(read.schedule.posts.length, 3);
    assert.equal(read.schedule.posts.find((post) => post.id === "ex-tosa")?.fase, "aprovado");
    const names = await readdir(dir);
    assert.deepEqual(names, ["conta1234abcd.json"]);
    await assert.rejects(() => storeScheduleIn(dir, "../segredo", schedule));
    const rejection = await readScheduleFrom(dir, "../segredo");
    assert.equal(rejection.ok, false);
    if (!rejection.ok) assert.equal(rejection.error, "conta");
  });
});
