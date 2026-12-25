import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "node:util";

import * as fc from "fast-check";

import { envValues, withEnvValues } from "../../scripts/env-file.mjs";

const NAMES = ["APP_URL", "DATABASE_URL", "BETTER_AUTH_SECRET", "PORT", "NOTE"] as const;
const name = fc.constantFrom(...NAMES);
const plain = fc.stringMatching(/^[A-Za-z0-9:/@?&=.,_-]{1,20}$/);
const value = fc.oneof(plain, fc.tuple(plain, fc.constantFrom(" ", "#", " # ", "'", '"', "`", "\\"), plain).map((parts) => parts.join("")));

const setting = fc.oneof(
  fc.tuple(fc.constantFrom("", "export ", "  "), name, fc.constantFrom("=", " = "), plain, fc.constantFrom("", " # note")).map((parts) => parts.join("")),
  fc.tuple(name, fc.constantFrom('"', "'"), plain, fc.constantFrom(" ", "#", "\n"), plain).map(([key, quote, start, between, end]) => `${key}=${quote}${start}${between}${end}${quote}`),
  name.map((key) => `${key}=`),
);
const line = fc.oneof({ arbitrary: setting, weight: 4 }, fc.constantFrom("", "# a note", "# PORT=1", "not a setting"));
const file = fc.tuple(fc.array(line, { maxLength: 8 }), fc.constantFrom("\n", "\r\n"), fc.boolean()).map(([lines, newline, closed]) => lines.join(newline) + (closed && lines.length ? newline : ""));
const changes: fc.Arbitrary<Record<string, string>> = fc.dictionary(name, value, { minKeys: 1, maxKeys: 3 });

describe("a .env file written by the setup", () => {
  it("gives back each new value, keeps every other setting and does not change when written again", () =>
    fc.assert(
      fc.property(file, changes, (text, values) => {
        const next = withEnvValues(text, values);
        assert.deepEqual(envValues(next), { ...envValues(text), ...values });
        assert.deepEqual({ ...parseEnv(next) }, { ...parseEnv(text), ...values });
        assert.equal(withEnvValues(next, values), next);
      }),
      { numRuns: 1000, examples: [["PORT=0", { APP_URL: "A" }]] },
    ));
});
