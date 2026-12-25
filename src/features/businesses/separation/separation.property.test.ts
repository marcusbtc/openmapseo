import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import * as fc from "fast-check";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.BILLING = "off";
process.env.APP_SECRET = "s".repeat(40);
process.env.APP_URL = "https://app.example.test";
process.env.DATAFORSEO_LOGIN = "login-of-this-test";
process.env.DATAFORSEO_PASSWORD = "password-of-this-test";

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "separation-"));
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { can, ROLES } = await import("@/features/team/roles");
const { EVERY_ASK } = await import("./asks");
const { storedRows, touchedBetween, worldOf } = await import("./world");

type Shape = import("./world").Shape;

const sent: string[] = [];
const RESULT = { status_code: 20000, cost: 0 };
const place = (placeId: string) => ({ type: "maps_search", title: "Bella", place_id: placeId, latitude: 30.27, longitude: -97.74, category: "Bakery", rank_group: 1, rank_absolute: 1 });

function answerTo(body: string) {
  const asked = /place_id:([\w-]+)/.exec(body)?.[1] ?? "ChIJ-bella";
  const items = [
    place(asked),
    { type: "organic", rank_group: 1, title: "Bella", domain: "bella.example", url: "https://bella.example/" },
    { type: "ai_overview", markdown: "Bella is a good bakery in Austin." },
    { keyword_data: { keyword: "croissant", keyword_info: { search_volume: 90, cpc: 1 } }, first_domain_serp_element: { rank_group: 2, url: "https://bella.example/" }, second_domain_serp_element: null },
  ];
  return { ...RESULT, id: "task-1", result: [{ total_count: items.length, items }] };
}

globalThis.fetch = async (address, init) => {
  const body = String(init?.body ?? "");
  sent.push(`${String(address)} ${body}`);
  return Response.json({ ...RESULT, tasks: [answerTo(body)] });
};

const shape: fc.Arbitrary<Shape> = fc.record({
  role: fc.constantFrom(...ROLES, "analista"),
  businesses: fc.array(fc.record({ active: fc.constantFrom(true, true, true, false), granted: fc.boolean() }), { minLength: 2, maxLength: 3 }),
  main: fc.nat(2),
  chosen: fc.nat(2),
});
const target = fc.nat(3);

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

const both = (granted: boolean) => [{ active: true, granted }, { active: true, granted: true }];
const PAST_BUGS: Array<[Shape, number]> = [
  [{ role: "dono", businesses: both(false), main: 0, chosen: 0 }, 1],
  [{ role: "analista", businesses: both(false), main: 1, chosen: 1 }, 0],
  [{ role: "dono", businesses: both(true), main: 1, chosen: 1 }, 2],
  [{ role: "leitor", businesses: both(true), main: 0, chosen: 0 }, 1],
];

describe("an action", () => {
  it("works only on the business it was asked for, and only for a person who may use it", () =>
    fc.assert(
      fc.property(shape, target, async (drawn, picked) => {
        const { accountId, targets: businesses } = await worldOf(drawn);
        const target = businesses[picked % businesses.length]!;
        const others = businesses.filter((business) => business !== target);
        let stored = await storedRows();
        for (const [name, { needs, run }] of EVERY_ASK) {
          sent.length = 0;
          const answer = await run(target, `key-${target.mark}`).catch((error: unknown) => error);
          const now = await storedRows();
          const touched = touchedBetween(stored, now);
          stored = now;
          const allowed = target.visible && can(drawn.role, needs);
          const elsewhere = touched.filter((row) => (row.accountId !== undefined && row.accountId !== accountId) || (row.business !== undefined && row.business !== target.id));
          assert.deepEqual(elsewhere, [], `"${name}" changed another business`);
          assert.ok(!sent.some((request) => others.some(({ mark }) => request.includes(mark))), `"${name}" asked a provider about another business`);
          if (!allowed) assert.deepEqual([touched, sent], [[], []], `"${name}" worked for a person who may not use the business`);
          if (allowed && target.active) assert.ok(touched.some((row) => row.business === target.id), `"${name}" kept nothing for a business that the person may use: ${JSON.stringify(answer)}`);
        }
        await db.account.deleteMany();
      }),
      { numRuns: 24, examples: PAST_BUGS, plugins: [fc.defaultReporter({ includeErrorInReport: true })] },
    ));
});
