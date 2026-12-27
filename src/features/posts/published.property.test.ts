import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import * as fc from "fast-check";

import { forgetPublication, readPublications, recordPublication, type Publications } from "./published";

const directory = mkdtempSync(path.join(tmpdir(), "published-property-"));
const post = fc.constantFrom("post-one", "post-two", "post-three");
const change = fc.oneof(fc.record({ kind: fc.constant("record" as const), post, name: fc.constantFrom("first", "second") }), fc.record({ kind: fc.constant("forget" as const), post }));
let accounts = 0;

describe("publications changed at the same moment", () => {
  after(() => rmSync(directory, { recursive: true, force: true }));

  it("end the same as when they are changed one after the other", () =>
    fc.assert(
      fc.property(fc.array(change, { minLength: 2, maxLength: 8 }), async (changes) => {
        accounts += 1;
        const account = `account${String(accounts).padStart(6, "0")}`;
        const expected: Publications = {};
        const writes = changes.map((item) => {
          if (item.kind === "forget") {
            delete expected[item.post];
            return forgetPublication(directory, account, item.post);
          }
          expected[item.post] = { at: "2027-01-01T10:00:00.000Z", googleName: item.name };
          return recordPublication(directory, account, item.post, expected[item.post]!);
        });
        await Promise.all(writes);
        assert.deepEqual(await readPublications(directory, account), expected);
      }),
      { examples: [[[{ kind: "record", post: "post-one", name: "first" }, { kind: "record", post: "post-two", name: "first" }]]] },
    ));
});
