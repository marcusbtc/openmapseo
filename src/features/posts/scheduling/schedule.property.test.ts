import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import * as fc from "fast-check";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import type { Command } from "../model";

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "calendar-property-"));
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { changeAccountSchedule, readAccountSchedule } = await import("./schedule");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

const id = fc.constantFrom("post-one", "post-two", "post-three");
const day = fc.constantFrom("2027-03-10", "2027-03-11");
const created = (post: string, dia: string): Command => ({ tipo: "criar", id: post, postType: "novidade", titulo: "Bread", texto: "Fresh bread every morning.", dia, cta: { tipo: "nenhum" } });
const command: fc.Arbitrary<Command> = fc.oneof(
  { arbitrary: fc.tuple(id, day).map(([post, dia]) => created(post, dia)), weight: 3 },
  fc.record({ tipo: fc.constant("editar" as const), id, titulo: fc.constantFrom("Cake", "Coffee") }),
  fc.record({ tipo: fc.constant("mover" as const), id, dia: day }),
  fc.record({ tipo: fc.constant("apagar" as const), id }),
);

async function calendarAfter(change: (accountId: string) => Promise<Array<{ ok: boolean }>>) {
  const account = await db.account.create({ data: { name: "Agency" } });
  const answers = await change(account.id);
  const stored = await readAccountSchedule(account.id);
  assert.ok(stored.ok);
  return { answers: answers.map(({ ok }) => ok), posts: stored.schedule.posts.map((post) => [post.id, post.titulo, post.dia]).sort() };
}

describe("a calendar changed by several requests at once", () => {
  it("ends the same, with the same answers, as when they come one after the other", () =>
    fc.assert(
      fc.property(fc.array(command, { minLength: 2, maxLength: 8 }), async (commands) => {
        const together = await calendarAfter((accountId) => Promise.all(commands.map((item) => changeAccountSchedule(accountId, item))));
        const inTurn = await calendarAfter(async (accountId) => {
          const answers = [];
          for (const item of commands) answers.push(await changeAccountSchedule(accountId, item));
          return answers;
        });
        assert.deepEqual(together, inTurn);
      }),
      { examples: [[[created("post-one", "2027-03-10"), created("post-two", "2027-03-10")]]] },
    ));
});
